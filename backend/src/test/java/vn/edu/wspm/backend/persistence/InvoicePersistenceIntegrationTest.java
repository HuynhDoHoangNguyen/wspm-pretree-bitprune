package vn.edu.wspm.backend.persistence;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.nio.file.Path;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.context.jdbc.SqlConfig;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;
import vn.edu.wspm.backend.auth.AuthTestKeys;
import vn.edu.wspm.backend.entities.InvoiceEntity;
import vn.edu.wspm.backend.entities.InvoiceItemEntity;

@SpringBootTest(properties = {
        "spring.config.import=", "spring.sql.init.mode=never", "spring.flyway.baseline-on-migrate=false",
        "spring.jpa.hibernate.ddl-auto=validate", "wdm.execution.enabled=false",
        "wdm.result-publication.enabled=false"
})
@Testcontainers
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@Sql(scripts = "/invoice/source-orders.sql", config = @SqlConfig(encoding = "UTF-8"))
@Transactional
class InvoicePersistenceIntegrationTest {
    private static final Instant ISSUED_AT = Instant.parse("2026-11-27T03:00:00.123456Z");
    private static final Instant PAID_AT = Instant.parse("2026-11-27T02:45:00Z");

    @Container
    static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4")
            .withDatabaseName("invoice_persistence")
            .withUrlParam("connectionTimeZone", "UTC")
            .withUrlParam("forceConnectionTimeZoneToSession", "true");

    @TempDir
    static Path storage;

    @Autowired
    JdbcTemplate jdbc;

    @PersistenceContext
    EntityManager entityManager;

    @DynamicPropertySource
    static void configure(DynamicPropertyRegistry properties) {
        properties.add("spring.datasource.url", MYSQL::getJdbcUrl);
        properties.add("spring.datasource.username", MYSQL::getUsername);
        properties.add("spring.datasource.password", MYSQL::getPassword);
        properties.add("wdm.snapshot-storage.root", () -> storage.toString());
        AuthTestKeys.properties(properties);
    }

    @Test
    void freshDatabaseMigratesAndRoundTripsInvoiceInSnapshotOrder() {
        assertEquals(List.of("1", "2", "3", "4", "5", "6"), jdbc.queryForList(
                "SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank", String.class));
        var invoice = persistComboInvoice();
        persistItem(invoice, 102, 2, "MOU-DEMO", "Chuột thử nghiệm", 2, "150000", "40000", "260000");
        persistItem(invoice, 101, 1, "LAP-DEMO", "Laptop thử nghiệm", 1, "1000000", "60000", "940000");

        entityManager.flush();
        entityManager.clear();
        jdbc.update("UPDATE PRODUCT SET name = 'New catalog name', current_price = 9 WHERE product_id = 'inv-laptop'");

        var saved = entityManager.find(InvoiceEntity.class, invoice.getInvoiceId());
        assertTrue(saved.getInvoiceNumber().matches("HD-[0-9]{8,}"));
        assertEquals(saved.getInvoiceId().longValue(), Long.parseLong(saved.getInvoiceNumber().substring(3)));
        assertEquals("DEMO-COMBO-01", saved.getOrderNumberSnapshot());
        assertEquals("inv-customer-a", saved.getCustomerId());
        assertEquals("inv-admin", saved.getIssuedByUserId());
        assertEquals("Cửa hàng thử nghiệm", saved.getSellerNameSnapshot());
        assertEquals("Nguyễn Văn A", saved.getBuyerNameSnapshot());
        assertEquals("20 Đường Mẫu, TP. Hồ Chí Minh", saved.getBuyerAddressSnapshot());
        assertEquals("BILLING", saved.getBuyerAddressType());
        assertEquals("VND", saved.getCurrencyCode());
        assertEquals(ISSUED_AT, saved.getIssuedAt());
        assertEquals("COD", saved.getPaymentMethod());
        assertEquals(PAID_AT, saved.getPaidAt());
        assertEquals(amount("1300000"), saved.getListSubtotal());
        assertEquals(amount("100000"), saved.getComboDiscountTotal());
        assertEquals(amount("50000"), saved.getOtherDiscountTotal());
        assertEquals(amount("30000"), saved.getShippingFee());
        assertEquals(amount("25000"), saved.getTaxTotal());
        assertEquals(amount("1205000"), saved.getGrandTotal());
        assertEquals(saved.getGrandTotal(), saved.getPaidAmount());

        var items = entityManager.createQuery("""
                SELECT item FROM InvoiceItemEntity item
                WHERE item.invoice.invoiceId = :id ORDER BY item.linePosition
                """, InvoiceItemEntity.class).setParameter("id", saved.getInvoiceId()).getResultList();
        assertEquals(List.of(1, 2), items.stream().map(InvoiceItemEntity::getLinePosition).toList());
        assertEquals(List.of(BigInteger.valueOf(101), BigInteger.valueOf(102)),
                items.stream().map(InvoiceItemEntity::getSourceOrderItemId).toList());
        assertEquals(List.of("LAP-DEMO", "MOU-DEMO"), items.stream().map(InvoiceItemEntity::getSkuSnapshot).toList());
        assertEquals("Laptop thử nghiệm", items.getFirst().getProductNameSnapshot());
        assertEquals("Combo thử nghiệm", items.getFirst().getComboNameSnapshot());
        assertEquals(2L, items.getLast().getQuantity());
        assertEquals(amount("1000000"), items.getFirst().getListUnitPrice());
        assertEquals(amount("40000"), items.getLast().getAllocatedDiscountAmount());
        assertEquals(List.of(amount("940000"), amount("260000")),
                items.stream().map(InvoiceItemEntity::getLineTotal).toList());
    }

    @Test
    void mysqlRejectsDuplicateOrderWrongCustomerAndInvalidLines() {
        var invoice = persistComboInvoice();
        persistItem(invoice, 101, 1, "LAP-DEMO", "Laptop thử nghiệm", 1, "1000000", "60000", "940000");
        entityManager.flush();
        long id = invoice.getInvoiceId();

        assertRejected(1062, "uk_invoice_order",
                () -> copyInvoice(id, "inv-order-combo", "inv-customer-a"));
        assertRejected(1452, "fk_invoice_order_customer",
                () -> copyInvoice(id, "inv-order-plain", "inv-customer-b"));
        assertRejected(1062, "uk_invoice_item_source", () -> insertLine(id, 101, 2, 1));
        assertRejected(1062, "uk_invoice_item_position", () -> insertLine(id, 102, 1, 1));
        assertRejected(3819, "chk_invoice_item_quantity", () -> insertLine(id, 102, 2, 0));
        assertRejected(3819, "chk_invoice_money",
                () -> jdbc.update("UPDATE INVOICE SET grand_total = 0 WHERE invoice_id = ?", id));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM INVOICE", Integer.class));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM INVOICE_ITEM", Integer.class));
    }

    private InvoiceEntity persistComboInvoice() {
        var invoice = InvoiceEntity.builder()
                .orderId("inv-order-combo").customerId("inv-customer-a").issuedByUserId("inv-admin").issuedAt(ISSUED_AT)
                .orderNumberSnapshot("DEMO-COMBO-01")
                .sellerNameSnapshot("Cửa hàng thử nghiệm").sellerAddressSnapshot("10 Đường Mẫu, TP. Hồ Chí Minh")
                .buyerNameSnapshot("Nguyễn Văn A").buyerAddressSnapshot("20 Đường Mẫu, TP. Hồ Chí Minh")
                .buyerAddressType("BILLING").currencyCode("VND")
                .listSubtotal(amount("1300000")).comboDiscountTotal(amount("100000"))
                .otherDiscountTotal(amount("50000")).shippingFee(amount("30000")).taxTotal(amount("25000"))
                .grandTotal(amount("1205000")).paymentMethod("COD").paidAmount(amount("1205000")).paidAt(PAID_AT)
                .build();
        entityManager.persist(invoice);
        return invoice;
    }

    private void persistItem(InvoiceEntity invoice, long sourceId, int position, String sku, String name,
            long quantity, String unitPrice, String discount, String total) {
        entityManager.persist(InvoiceItemEntity.builder()
                .invoice(invoice).sourceOrderItemId(BigInteger.valueOf(sourceId)).linePosition(position)
                .skuSnapshot(sku).productNameSnapshot(name).comboNameSnapshot("Combo thử nghiệm")
                .quantity(quantity).listUnitPrice(amount(unitPrice)).allocatedDiscountAmount(amount(discount))
                .lineTotal(amount(total)).build());
    }

    private void copyInvoice(long invoiceId, String orderId, String customerId) {
        jdbc.update("""
                INSERT INTO INVOICE (order_id, customer_id, issued_by_user_id, issued_at, order_number_snapshot,
                    seller_name_snapshot, seller_address_snapshot, buyer_name_snapshot, buyer_address_snapshot,
                    buyer_address_type, currency_code, list_subtotal, combo_discount_total, other_discount_total,
                    shipping_fee, tax_total, grand_total, payment_method, paid_amount, paid_at)
                SELECT ?, ?, issued_by_user_id, issued_at, order_number_snapshot,
                    seller_name_snapshot, seller_address_snapshot, buyer_name_snapshot, buyer_address_snapshot,
                    buyer_address_type, currency_code, list_subtotal, combo_discount_total, other_discount_total,
                    shipping_fee, tax_total, grand_total, payment_method, paid_amount, paid_at
                FROM INVOICE WHERE invoice_id = ?
                """, orderId, customerId, invoiceId);
    }

    private void insertLine(long invoiceId, long sourceId, int position, long quantity) {
        jdbc.update("""
                INSERT INTO INVOICE_ITEM (invoice_id, source_order_item_id, line_position, sku_snapshot,
                    product_name_snapshot, quantity, list_unit_price, allocated_discount_amount, line_total)
                VALUES (?, ?, ?, 'TEST', 'Fixture', ?, 0, 0, 0)
                """, invoiceId, sourceId, position, quantity);
    }

    private static void assertRejected(int errorCode, String constraint, Runnable write) {
        var error = assertThrows(DataAccessException.class, write::run);
        var cause = assertInstanceOf(SQLException.class, error.getMostSpecificCause());
        assertEquals(errorCode, cause.getErrorCode());
        assertTrue(cause.getMessage().contains(constraint), cause.getMessage());
    }

    private static BigDecimal amount(String value) {
        return new BigDecimal(value).setScale(2);
    }
}
