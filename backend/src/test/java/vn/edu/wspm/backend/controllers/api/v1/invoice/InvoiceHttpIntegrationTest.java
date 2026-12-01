package vn.edu.wspm.backend.controllers.api.v1.invoice;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import vn.edu.wspm.backend.auth.AuthTestKeys;
import vn.edu.wspm.backend.services.auth.AuthSessionService;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.config.import=", "spring.flyway.baseline-on-migrate=false",
        "wdm.execution.enabled=false", "wdm.result-publication.enabled=false",
        "invoice.seller-name=Cửa hàng thử nghiệm", "invoice.seller-address=10 Đường Mẫu, TP. Hồ Chí Minh"
})
@Testcontainers
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class InvoiceHttpIntegrationTest {
    private static final String ADMIN = "/api/v1/admin/invoices";
    private static final String ORDERS = "/api/v1/admin/orders";
    private static final String PERSONAL = "/api/v1/me/invoices";
    private static final String COMBO = "inv-order-combo";
    private static final String PLAIN = "inv-order-plain";
    private static final String COMBO_NUMBER = "DEMO-COMBO-01";
    private static final String PLAIN_NUMBER = "DEMO-PLAIN-01";
    private static final String TEST_PASSWORD = "synthetic-invoice-test-password";
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    @Container
    static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4")
            .withDatabaseName("invoice_http")
            .withCommand("--log-bin-trust-function-creators=1")
            .withUrlParam("connectionTimeZone", "UTC")
            .withUrlParam("forceConnectionTimeZoneToSession", "true");

    @TempDir static Path storage;
    @LocalServerPort int port;

    @Autowired DataSource dataSource;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper json;
    @Autowired AuthSessionService sessions;
    @Autowired PasswordEncoder encoder;

    private static String admin;
    private static String secondAdmin;
    private static String buyer;
    private static String otherBuyer;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry props) {
        props.add("spring.datasource.url", MYSQL::getJdbcUrl);
        props.add("spring.datasource.username", MYSQL::getUsername);
        props.add("spring.datasource.password", MYSQL::getPassword);
        props.add("wdm.snapshot-storage.root", () -> storage.toString());
        AuthTestKeys.properties(props);
    }

    @BeforeEach
    void fixtures() {
        if (admin == null) {
            var fixture = new ResourceDatabasePopulator(new ClassPathResource("invoice/source-orders.sql"));
            fixture.setSqlScriptEncoding("UTF-8");
            fixture.execute(dataSource);
            jdbc.update("""
                    INSERT INTO ORDER_ADDRESS (order_address_id, order_id, address_type, recipient_name, phone,
                            address_line, ward_name, district_name, province_name)
                    SELECT 'inv-combo-shipping', order_id, 'SHIPPING', recipient_name, phone, address_line,
                            ward_name, district_name, province_name FROM ORDER_ADDRESS WHERE order_address_id = 'inv-billing'
                    """);
            var password = encoder.encode(TEST_PASSWORD);
            jdbc.update("UPDATE USER_ACCOUNT SET password_hash = ? WHERE user_id LIKE 'inv-%'", password);
            jdbc.update("""
                    INSERT INTO USER_ACCOUNT(user_id, username, password_hash, display_name, status)
                    VALUES ('inv-admin-2', 'invoice-test-admin-2', ?, 'Another admin', 'ACTIVE')
                    """, password);
            jdbc.update("INSERT INTO USER_ROLE(user_id, role_id) VALUES ('inv-admin-2', 'inv-role-admin')");
            admin = login("invoice-test-admin");
            secondAdmin = login("invoice-test-admin-2");
            buyer = login("invoice-test-a");
            otherBuyer = login("invoice-test-b");
        }

        jdbc.update("DELETE FROM INVOICE_ITEM");
        jdbc.update("DELETE FROM INVOICE");
        jdbc.update("UPDATE ORDERS SET status = 'COMPLETED', grand_total = 1205000 WHERE order_id = ?", COMBO);
        jdbc.update("""
                UPDATE PAYMENT SET status = 'PAID', paid_amount = 1205000, refunded_amount = 0
                WHERE order_id = ?
                """, COMBO);
        jdbc.update("UPDATE ORDER_ADDRESS SET address_line = '20 Đường Mẫu' WHERE order_address_id = 'inv-billing'");
        jdbc.update("UPDATE ORDER_ITEM SET product_name_snapshot = 'Laptop thử nghiệm' WHERE order_item_id = 101");
    }

    @AfterAll
    static void closeHttp() {
        HTTP.close();
    }

    @Test
    void publishesComboAndPlainAndProtectsCustomerRead() throws Exception {
        var preview = data(preview(COMBO_NUMBER), 200);
        assertTrue(preview.path("eligible").asBoolean());
        assertEquals("1205000.00", preview.at("/document/totals/grandTotal").asString());
        var posted = issue(COMBO, version(preview), admin);
        var issued = data(posted, 201);
        var id = issued.path("invoiceId").asString();
        assertEquals(ADMIN + "/" + id, posted.headers().firstValue("Location").orElseThrow());
        assertEquals(preview.get("document"), issued.get("document"));
        assertEquals("100000.00", issued.at("/document/totals/comboDiscountTotal").asString());
        assertEquals("Combo thử nghiệm", issued.at("/document/items/0/comboName").asString());
        assertEquals("940000.00", issued.at("/document/items/0/lineTotal").asString());
        assertEquals("260000.00", issued.at("/document/items/1/lineTotal").asString());

        var guestPreview = data(preview(PLAIN_NUMBER), 200);
        assertTrue(guestPreview.path("eligible").asBoolean());
        assertEquals("SHIPPING", guestPreview.at("/document/buyerAddressType").asString());
        var guest = data(issue(PLAIN, version(guestPreview), admin), 201);
        assertEquals("530000.00", guest.at("/document/totals/grandTotal").asString());
        counts(2, 3);

        assertEquals(issued, data(get(PERSONAL + "/" + id, buyer), 200));
        assertEquals("1", data(get(PERSONAL, buyer), 200).path("totalElements").asString());
        assertEquals("0", data(get(PERSONAL, otherBuyer), 200).path("totalElements").asString());
        error(get(PERSONAL + "/" + id, otherBuyer), 404, "RESOURCE_NOT_FOUND");
        error(get(PERSONAL + "/9223372036854775807", otherBuyer), 404, "RESOURCE_NOT_FOUND");
        error(get(PERSONAL + "/" + guest.path("invoiceId").asString(), buyer), 404, "RESOURCE_NOT_FOUND");
        var anonymous = get(PERSONAL, null);
        error(anonymous, 401, "AUTHENTICATION_REQUIRED");
        assertEquals("Bearer", anonymous.headers().firstValue("WWW-Authenticate").orElseThrow());
        error(get(PERSONAL, admin), 403, "ACCESS_DENIED");
        error(get(ADMIN, buyer), 403, "ACCESS_DENIED");
        error(issue(COMBO, version(preview), buyer), 403, "ACCESS_DENIED");
        error(get(PERSONAL + "?customerId=inv-customer-b", buyer), 400, "VALIDATION_FAILED");
        error(request("POST", PERSONAL, "{}", buyer), 403, "ACCESS_DENIED");

        jdbc.update("UPDATE PRODUCT SET name = 'Changed catalog', current_price = 9 WHERE product_id = 'inv-laptop'");
        jdbc.update("UPDATE ORDER_ITEM SET product_name_snapshot = 'Changed source' WHERE order_item_id = 101");
        jdbc.update("UPDATE ORDERS SET status = 'REFUNDED' WHERE order_id = ?", COMBO);
        assertEquals(issued, data(get(ADMIN + "/" + id, admin), 200));
        assertEquals(issued, data(issue(COMBO, version(preview), secondAdmin), 200));
        assertEquals(id, data(preview(COMBO_NUMBER), 200).at("/existingInvoice/invoiceId").asString());
        counts(2, 3);
    }

    @Test
    void rejectsIneligibleOrdersAndFinancialMismatches() throws Exception {
        assertBlocked("DEMO-CANCELLED-01", "inv-order-cancelled", "ORDER_NOT_COMPLETED");
        assertBlocked("DEMO-UNPAID-01", "inv-order-unpaid", "PAYMENT_UNCONFIRMED");
        jdbc.update("UPDATE PAYMENT SET status = 'PENDING' WHERE order_id = ?", COMBO);
        assertBlocked(COMBO_NUMBER, COMBO, "PAYMENT_UNCONFIRMED");
        jdbc.update("UPDATE PAYMENT SET status = 'PAID', paid_amount = 1 WHERE order_id = ?", COMBO);
        assertBlocked(COMBO_NUMBER, COMBO, "PAYMENT_MISMATCH");
        jdbc.update("UPDATE PAYMENT SET paid_amount = 1205000, refunded_amount = 1 WHERE order_id = ?", COMBO);
        assertBlocked(COMBO_NUMBER, COMBO, "PAYMENT_REFUNDED");
        jdbc.update("UPDATE PAYMENT SET refunded_amount = 0 WHERE order_id = ?", COMBO);
        jdbc.update("UPDATE ORDER_ADDRESS SET address_line = ' ' WHERE order_address_id = 'inv-billing'");
        assertBlocked(COMBO_NUMBER, COMBO, "BUYER_ADDRESS_MISSING");
        jdbc.update("UPDATE ORDER_ADDRESS SET address_line = '20 Đường Mẫu' WHERE order_address_id = 'inv-billing'");
        jdbc.update("UPDATE ORDERS SET grand_total = 1105000 WHERE order_id = ?", COMBO);
        jdbc.update("UPDATE PAYMENT SET paid_amount = 1105000 WHERE order_id = ?", COMBO);
        assertBlocked(COMBO_NUMBER, COMBO, "ORDER_TOTALS_INCONSISTENT");
        counts(0, 0);
    }

    @Test
    void requiresANewPreviewAfterSourceOrPaymentChanges() throws Exception {
        var initial = version(data(preview(COMBO_NUMBER), 200));
        jdbc.update("UPDATE ORDER_ITEM SET product_name_snapshot = 'Updated before issue' WHERE order_item_id = 101");
        error(issue(COMBO, initial, admin), 409, "STALE_INVOICE_PREVIEW");
        var updated = version(data(preview(COMBO_NUMBER), 200));
        assertFalse(initial.equals(updated));
        jdbc.update("UPDATE PAYMENT SET status = 'PENDING' WHERE order_id = ?", COMBO);
        error(issue(COMBO, updated, admin), 409, "INVOICE_NOT_ELIGIBLE");
        counts(0, 0);
    }

    @Test
    void twoAdminsReceiveOneCommittedInvoice() throws Exception {
        String version = version(data(preview(COMBO_NUMBER), 200));
        try (var pool = Executors.newFixedThreadPool(2)) {
            var start = new CountDownLatch(1);
            var a = pool.submit(() -> {
                start.await();
                return issue(COMBO, version, admin);
            });
            var b = pool.submit(() -> {
                start.await();
                return issue(COMBO, version, secondAdmin);
            });
            start.countDown();
            var one = a.get(25, TimeUnit.SECONDS);
            var two = b.get(25, TimeUnit.SECONDS);
            assertEquals(List.of(200, 201), List.of(one.statusCode(), two.statusCode()).stream().sorted().toList());
            assertEquals(data(one, one.statusCode()), data(two, two.statusCode()));
        }
        counts(1, 2);
    }

    @Test
    void aSourceLockTimeoutIsRetryableAndDoesNotWriteAnInvoice() throws Exception {
        String version = version(data(preview(COMBO_NUMBER), 200));
        try (var blocker = dataSource.getConnection();
                var lock = blocker.prepareStatement("SELECT order_id FROM ORDERS WHERE order_id = ? FOR UPDATE")) {
            blocker.setAutoCommit(false);
            lock.setString(1, COMBO);
            try (var rows = lock.executeQuery()) {
                assertTrue(rows.next());
                error(issue(COMBO, version, admin), 503, "SERVICE_UNAVAILABLE");
                counts(0, 0);
            } finally {
                blocker.rollback();
            }
        }
        data(issue(COMBO, version, admin), 201);
        counts(1, 2);
    }

    @Test
    void aSecondLineFailureRollsBackHeaderAndFirstLine() throws Exception {
        String version = version(data(preview(COMBO_NUMBER), 200));
        jdbc.execute("""
                CREATE TRIGGER invoice_fail_second_line BEFORE INSERT ON INVOICE_ITEM
                FOR EACH ROW SET NEW.quantity = IF(NEW.line_position = 2, 0, NEW.quantity)
                """);
        try {
            error(issue(COMBO, version, admin), 500, "INTERNAL_ERROR");
            counts(0, 0);
        } finally {
            jdbc.execute("DROP TRIGGER invoice_fail_second_line");
        }
        data(issue(COMBO, version, admin), 201);
        counts(1, 2);
    }

    @Test
    void listsWithStableTiesAndValidatesInput() throws Exception {
        var first = data(issue(COMBO, version(data(preview(COMBO_NUMBER), 200)), admin), 201);
        var second = data(issue(PLAIN, version(data(preview(PLAIN_NUMBER), 200)), admin), 201);
        jdbc.update("UPDATE INVOICE SET issued_at = '2026-11-27 03:00:00'");
        var firstPage = data(get(ADMIN + "?size=1", admin), 200);
        assertEquals("2", firstPage.path("totalElements").asString());
        assertEquals(second.path("invoiceId"), firstPage.at("/items/0/invoiceId"));
        assertEquals(first.path("invoiceId"), data(get(ADMIN + "?page=1&size=1", admin), 200).at("/items/0/invoiceId"));
        assertEquals("1", data(get(ADMIN + "?orderNumber=" + COMBO_NUMBER, admin), 200).path("totalElements").asString());
        assertEquals(first.path("invoiceId"), data(get(ADMIN + "?invoiceNumber=" + first.path("invoiceNumber").asString(),
                admin), 200).at("/items/0/invoiceId"));
        assertEquals("2", data(get(ADMIN + "?from=2026-11-27T03:00:00Z", admin), 200).path("totalElements").asString());
        assertEquals("0", data(get(ADMIN + "?to=2026-11-27T03:00:00Z", admin), 200).path("totalElements").asString());
        error(get(ADMIN + "?page=2147483647&size=100", admin), 400, "VALIDATION_FAILED");
        error(get(ADMIN + "?page=0&page=1", admin), 400, "VALIDATION_FAILED");
        error(get(ADMIN + "/01", admin), 400, "VALIDATION_FAILED");
        error(get(ADMIN + "?from=2026-11-27T03:00:00", admin), 400, "VALIDATION_FAILED");
        error(preview("MISSING"), 404, "RESOURCE_NOT_FOUND");
        error(request("POST", ORDERS + "/" + COMBO + "/invoice",
                "{\"previewVersion\":\"a\",\"previewVersion\":\"b\"}", admin), 400, "MALFORMED_REQUEST");
    }

    private String login(String username) {
        return sessions.login(username, TEST_PASSWORD).response().accessToken();
    }

    private void assertBlocked(String orderNumber, String orderId, String reason) throws Exception {
        var preview = data(preview(orderNumber), 200);
        assertFalse(preview.path("eligible").asBoolean());
        assertTrue(preview.path("previewVersion").isNull());
        assertTrue(preview.path("reasons").values().stream().anyMatch(item -> reason.equals(item.path("code").asString())));
        var failure = error(issue(orderId, "0".repeat(64), admin), 409, "INVOICE_NOT_ELIGIBLE");
        assertTrue(failure.path("details").values().stream().anyMatch(item -> reason.equals(item.path("code").asString())));
    }

    private static String version(JsonNode preview) {
        String version = preview.path("previewVersion").asString();
        assertTrue(version.matches("[0-9a-f]{64}"));
        return version;
    }

    private void counts(int invoices, int lines) {
        assertEquals(invoices, jdbc.queryForObject("SELECT COUNT(*) FROM INVOICE", Integer.class));
        assertEquals(lines, jdbc.queryForObject("SELECT COUNT(*) FROM INVOICE_ITEM", Integer.class));
    }

    private HttpResponse<String> preview(String orderNumber) throws Exception {
        return get(ORDERS + "/invoice-preview?orderNumber=" + orderNumber, admin);
    }

    private HttpResponse<String> issue(String orderId, String version, String token) throws Exception {
        return request("POST", ORDERS + "/" + orderId + "/invoice", "{\"previewVersion\":\"" + version + "\"}", token);
    }

    private HttpResponse<String> get(String path, String token) throws Exception {
        return request("GET", path, null, token);
    }

    private HttpResponse<String> request(String method, String path, String body, String token) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(22)).header("Accept", "application/json");
        if (token != null) request.header("Authorization", "Bearer " + token);
        if (body != null) request.header("Content-Type", "application/json");
        request.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
        return HTTP.send(request.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
    }

    private JsonNode data(HttpResponse<String> response, int status) {
        var envelope = body(response, status);
        assertEquals("SUCCESS", envelope.path("code").asString());
        return envelope.path("data");
    }

    private JsonNode error(HttpResponse<String> response, int status, String code) {
        var error = body(response, status);
        assertEquals(code, error.path("code").asString());
        return error;
    }

    private JsonNode body(HttpResponse<String> response, int status) {
        assertEquals(status, response.statusCode(), response.body());
        var envelope = json.readTree(response.body());
        assertEquals("no-store", response.headers().firstValue("Cache-Control").orElseThrow());
        assertEquals(response.headers().firstValue("X-Request-Id").orElseThrow(), envelope.path("requestId").asString());
        return envelope;
    }
}
