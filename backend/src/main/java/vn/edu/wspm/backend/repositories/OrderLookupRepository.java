package vn.edu.wspm.backend.repositories;

import static vn.edu.wspm.backend.dto.order.OrderLookupResponse.*;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class OrderLookupRepository {
    private static final String OWNER = """
            EXISTS (SELECT 1 FROM CUSTOMER c WHERE c.customer_id = o.customer_id AND c.user_id = :owner)
            """.strip();
    private static final Pattern PRODUCT_IMAGE_PATH =
            Pattern.compile("/uploads/products/[A-Za-z0-9_-][A-Za-z0-9_.-]*\\.(?i:jpg|jpeg|png|gif)");

    private final NamedParameterJdbcTemplate jdbc;

    public OrderLookupRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public OrderPage list(Filters filters, String owner) {
        var parameters = new MapSqlParameterSource();
        var predicates = new ArrayList<String>();
        if (owner != null) {
            predicates.add(OWNER);
            parameters.addValue("owner", owner);
        }
        if (filters.orderNumber() != null) {
            predicates.add("o.order_number = :orderNumber");
            parameters.addValue("orderNumber", filters.orderNumber());
        }
        if (filters.status() != null) {
            predicates.add("o.status = :status");
            parameters.addValue("status", filters.status());
        }
        String where = predicates.isEmpty() ? "" : " WHERE " + String.join(" AND ", predicates);
        long total = jdbc.queryForObject("SELECT COUNT(*) FROM ORDERS o" + where, parameters, Long.class);
        long offset = (long) filters.page() * filters.size();
        if (offset >= total) return new OrderPage(total, List.of());

        parameters.addValue("limit", filters.size()).addValue("offset", offset);
        var rows = jdbc.query("""
                SELECT o.order_number, o.ordered_at, o.customer_id, o.status, o.grand_total, o.currency_code,
                       p.status AS payment_status
                FROM ORDERS o LEFT JOIN PAYMENT p ON p.order_id = o.order_id
                """ + where + " ORDER BY o.ordered_at DESC, o.order_id DESC LIMIT :limit OFFSET :offset",
                parameters, (rs, row) -> new SummaryRow(rs.getString("order_number"), instant(rs, "ordered_at"),
                        rs.getString("customer_id"), rs.getString("status"), rs.getString("payment_status"),
                        money(rs, "grand_total"), rs.getString("currency_code")));
        return new OrderPage(total, rows);
    }

    public Optional<DetailRow> find(String orderNumber, String owner) {
        var parameters = new MapSqlParameterSource("orderNumber", orderNumber);
        if (owner != null) parameters.addValue("owner", owner);
        return jdbc.query("""
                SELECT o.order_id, o.order_number, o.ordered_at, o.completed_at, o.status, o.source, o.customer_id,
                       o.currency_code, o.list_subtotal, o.combo_discount_total, o.other_discount_total,
                       o.shipping_fee, o.tax_total, o.grand_total,
                       a.order_address_id, a.recipient_name, a.phone, a.address_line, a.ward_name, a.district_name,
                       a.province_name, a.postal_code, a.country_code,
                       p.method, p.status AS payment_status, p.currency_code AS payment_currency,
                       p.paid_amount, p.refunded_amount, p.paid_at, v.invoice_id
                FROM ORDERS o
                LEFT JOIN ORDER_ADDRESS a ON a.order_id = o.order_id AND a.address_type = 'SHIPPING'
                LEFT JOIN PAYMENT p ON p.order_id = o.order_id
                LEFT JOIN INVOICE v ON v.order_id = o.order_id AND v.customer_id = o.customer_id
                WHERE o.order_number = :orderNumber
                """ + (owner == null ? "" : " AND " + OWNER), parameters, (rs, row) -> detailRow(rs))
                .stream().findFirst();
    }

    public List<Item> items(String orderId) {
        return readItems(orderId, "", (rs, row) -> orderItem(rs));
    }

    public List<CustomerItem> customerItems(String orderId) {
        return readItems(orderId, """
                , (SELECT image.image_url FROM PRODUCT_IMAGE image
                   WHERE image.product_id = i.product_id
                   ORDER BY image.display_order LIMIT 1) AS product_image_url
                """, (rs, row) -> {
            Item item = orderItem(rs);
            String imageUrl = rs.getString("product_image_url");
            if (imageUrl != null && (imageUrl.contains("..") || !PRODUCT_IMAGE_PATH.matcher(imageUrl).matches())) {
                imageUrl = null;
            }
            return new CustomerItem(item.sku(), item.productName(), item.quantity(), item.listUnitPrice(),
                    item.allocatedDiscountAmount(), item.lineTotal(), item.comboName(), imageUrl);
        });
    }

    private <T> List<T> readItems(String orderId, String imageColumn, RowMapper<T> mapper) {
        return jdbc.query("""
                SELECT i.sku_snapshot, i.product_name_snapshot, i.quantity, i.list_unit_price,
                       i.allocated_discount_amount, i.line_total, c.combo_name_snapshot %s
                FROM ORDER_ITEM i
                LEFT JOIN ORDER_APPLIED_COMBO c
                    ON c.order_applied_combo_id = i.order_applied_combo_id AND c.order_id = i.order_id
                WHERE i.order_id = :orderId
                ORDER BY i.order_item_id ASC
                """.formatted(imageColumn), new MapSqlParameterSource("orderId", orderId), mapper);
    }

    private static Item orderItem(ResultSet rs) throws SQLException {
        return new Item(rs.getString("sku_snapshot"), rs.getString("product_name_snapshot"), rs.getLong("quantity"),
                money(rs, "list_unit_price"), money(rs, "allocated_discount_amount"),
                money(rs, "line_total"), rs.getString("combo_name_snapshot"));
    }

    public List<AppliedCombo> combos(String orderId) {
        return jdbc.query("""
                SELECT combo_name_snapshot, discount_amount, currency_code
                FROM ORDER_APPLIED_COMBO WHERE order_id = :orderId
                ORDER BY order_applied_combo_id ASC
                """, new MapSqlParameterSource("orderId", orderId), (rs, row) ->
                new AppliedCombo(rs.getString("combo_name_snapshot"), money(rs, "discount_amount"),
                        rs.getString("currency_code")));
    }

    public List<StatusChange> history(String orderId) {
        return jdbc.query("""
                SELECT from_status, to_status, created_at, reason
                FROM ORDER_STATUS_HISTORY WHERE order_id = :orderId
                ORDER BY created_at DESC, order_status_history_id DESC
                """, new MapSqlParameterSource("orderId", orderId), (rs, row) ->
                new StatusChange(rs.getString("from_status"), rs.getString("to_status"), instant(rs, "created_at"),
                        rs.getString("reason")));
    }

    private static DetailRow detailRow(ResultSet rs) throws SQLException {
        var totals = new Totals(money(rs, "list_subtotal"), money(rs, "combo_discount_total"),
                money(rs, "other_discount_total"), money(rs, "shipping_fee"), money(rs, "tax_total"),
                money(rs, "grand_total"), rs.getString("currency_code"));
        var address = rs.getString("order_address_id") == null ? null : new ShippingAddress(
                rs.getString("recipient_name"), rs.getString("phone"), rs.getString("address_line"),
                rs.getString("ward_name"), rs.getString("district_name"), rs.getString("province_name"),
                rs.getString("postal_code"), rs.getString("country_code"));
        String paymentStatus = rs.getString("payment_status");
        var payment = paymentStatus == null ? null : new Payment(rs.getString("method"), paymentStatus,
                rs.getString("payment_currency"), money(rs, "paid_amount"), money(rs, "refunded_amount"),
                instant(rs, "paid_at"));
        Long invoiceId = rs.getObject("invoice_id", Long.class);
        var invoice = invoiceId == null ? null : new Invoice(invoiceId.toString(),
                String.format(Locale.ROOT, "HD-%08d", invoiceId));
        return new DetailRow(rs.getString("order_id"), rs.getString("order_number"), instant(rs, "ordered_at"),
                rs.getString("status"), instant(rs, "completed_at"), rs.getString("source"), rs.getString("customer_id"),
                totals, address, payment, invoice);
    }

    private static String money(ResultSet rs, String column) throws SQLException {
        return rs.getBigDecimal(column).toPlainString();
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        var value = rs.getObject(column, LocalDateTime.class);
        return value == null ? null : value.toInstant(ZoneOffset.UTC);
    }

    public record Filters(int page, int size, String orderNumber, String status) {}

    public record OrderPage(long total, List<SummaryRow> rows) {}

    public record SummaryRow(String orderNumber, Instant orderedAt, String customerId, String status,
            String paymentStatus, String grandTotal, String currencyCode) {}

    public record DetailRow(String orderId, String orderNumber, Instant orderedAt, String status, Instant completedAt,
            String source, String customerId, Totals totals, ShippingAddress shippingAddress, Payment payment,
            Invoice invoice) {}
}
