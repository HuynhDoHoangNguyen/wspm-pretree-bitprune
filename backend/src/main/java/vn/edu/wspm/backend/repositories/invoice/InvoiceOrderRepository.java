package vn.edu.wspm.backend.repositories.invoice;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class InvoiceOrderRepository {
    private static final String ORDER_COLUMNS = """
            SELECT order_id, order_number, customer_id, status, completed_at, currency_code,
                list_subtotal, combo_discount_total, other_discount_total, shipping_fee, tax_total, grand_total
            FROM ORDERS
            """;

    private final JdbcTemplate jdbc;

    public InvoiceOrderRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<Order> findByNumber(String number) {
        return jdbc.query(ORDER_COLUMNS + " WHERE order_number = ?", InvoiceOrderRepository::order, number)
                .stream().findFirst();
    }

    public Optional<Order> lockOrder(String id) {
        return jdbc.query(ORDER_COLUMNS + " WHERE order_id = ? FOR UPDATE", InvoiceOrderRepository::order, id)
                .stream().findFirst();
    }

    // On issue use current locking reads in fixed order, with order-key ranges in InnoDB REPEATABLE READ.
    public Source read(Order order, boolean lock) {
        String locking = lock ? " FOR UPDATE" : "";
        var payment = jdbc.query("""
                SELECT payment_id, method, status, currency_code, paid_amount, refunded_amount, paid_at
                FROM PAYMENT WHERE order_id = ?
                """ + locking, (rs, row) -> new Payment(rs.getString("payment_id"), rs.getString("method"),
                rs.getString("status"), rs.getString("currency_code"), rs.getBigDecimal("paid_amount"),
                rs.getBigDecimal("refunded_amount"), instant(rs, "paid_at")), order.id()).stream().findFirst();
        var addresses = jdbc.query("""
                SELECT address_type, recipient_name, address_line, ward_name, district_name, province_name,
                    postal_code, country_code
                FROM ORDER_ADDRESS WHERE order_id = ? ORDER BY address_type
                """ + locking, (rs, row) -> new Address(rs.getString("address_type"), rs.getString("recipient_name"),
                rs.getString("address_line"), rs.getString("ward_name"), rs.getString("district_name"),
                rs.getString("province_name"), rs.getString("postal_code"), rs.getString("country_code")), order.id());
        var combos = jdbc.query("""
                SELECT order_applied_combo_id, combo_name_snapshot, currency_code, discount_amount
                FROM ORDER_APPLIED_COMBO WHERE order_id = ? ORDER BY order_applied_combo_id
                """ + locking, (rs, row) -> new Combo(rs.getString("order_applied_combo_id"),
                rs.getString("combo_name_snapshot"), rs.getString("currency_code"),
                rs.getBigDecimal("discount_amount")), order.id());
        var lines = jdbc.query("""
                SELECT order_item_id, order_applied_combo_id, sku_snapshot, product_name_snapshot,
                    quantity, list_unit_price, allocated_discount_amount, line_total
                FROM ORDER_ITEM WHERE order_id = ? ORDER BY order_item_id
                """ + locking, (rs, row) -> new Line(rs.getBigDecimal("order_item_id").toBigIntegerExact(),
                rs.getString("order_applied_combo_id"), rs.getString("sku_snapshot"),
                rs.getString("product_name_snapshot"), rs.getLong("quantity"), rs.getBigDecimal("list_unit_price"),
                rs.getBigDecimal("allocated_discount_amount"), rs.getBigDecimal("line_total")), order.id());
        var address = addresses.stream().filter(value -> "BILLING".equals(value.type())).findFirst()
                .or(() -> addresses.stream().filter(value -> "SHIPPING".equals(value.type())).findFirst());
        return new Source(order, payment.orElse(null), address.orElse(null), List.copyOf(combos), List.copyOf(lines));
    }

    private static Order order(ResultSet rs, int row) throws SQLException {
        return new Order(rs.getString("order_id"), rs.getString("order_number"), rs.getString("customer_id"),
                rs.getString("status"), instant(rs, "completed_at"), rs.getString("currency_code"),
                rs.getBigDecimal("list_subtotal"), rs.getBigDecimal("combo_discount_total"),
                rs.getBigDecimal("other_discount_total"), rs.getBigDecimal("shipping_fee"),
                rs.getBigDecimal("tax_total"), rs.getBigDecimal("grand_total"));
    }

    private static Instant instant(ResultSet rs, String name) throws SQLException {
        var timestamp = rs.getObject(name, LocalDateTime.class);
        return timestamp == null ? null : timestamp.toInstant(ZoneOffset.UTC);
    }

    public record Order(String id, String number, String customerId, String status, Instant completedAt,
            String currency, BigDecimal subtotal, BigDecimal comboDiscount, BigDecimal otherDiscount,
            BigDecimal shipping, BigDecimal tax, BigDecimal total) {}

    public record Payment(String id, String method, String status, String currency, BigDecimal paid,
            BigDecimal refunded, Instant paidAt) {}

    public record Address(String type, String name, String line, String ward, String district,
            String province, String postalCode, String country) {}

    public record Combo(String id, String name, String currency, BigDecimal discount) {}

    public record Line(BigInteger id, String comboId, String sku, String name, long quantity,
            BigDecimal price, BigDecimal discount, BigDecimal total) {}

    public record Source(Order order, Payment payment, Address address, List<Combo> combos, List<Line> lines) {}
}
