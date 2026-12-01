package vn.edu.wspm.backend.controllers.api.v1.order;

import static org.junit.jupiter.api.Assertions.*;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import javax.sql.DataSource;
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
class OrderLookupHttpIntegrationTest {
    private static final String ADMIN = "/api/v1/admin/orders";
    private static final String MINE = "/api/v1/me/orders";
    private static final String COMBO = "DEMO-COMBO-01";
    private static final String UNPAID = "DEMO-UNPAID-01";
    private static final String CANCELLED = "DEMO-CANCELLED-01";
    private static final String PLAIN = "DEMO-PLAIN-01";
    private static final String SPECIAL = "ORD/+ %&";
    private static final String PASSWORD = "synthetic-order-lookup-test-password";
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    @Container
    static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4")
            .withDatabaseName("order_lookup_http")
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
    private static String customerA;
    private static String customerB;
    private static String unlinked;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry props) {
        props.add("spring.datasource.url", MYSQL::getJdbcUrl);
        props.add("spring.datasource.username", MYSQL::getUsername);
        props.add("spring.datasource.password", MYSQL::getPassword);
        props.add("wdm.snapshot-storage.root", () -> storage.toString());
        AuthTestKeys.properties(props);
    }

    @BeforeEach
    void loadFixtures() {
        if (admin != null) return;
        var fixture = new ResourceDatabasePopulator(new ClassPathResource("invoice/source-orders.sql"));
        fixture.setSqlScriptEncoding("UTF-8");
        fixture.execute(dataSource);
        String hash = encoder.encode(PASSWORD);
        jdbc.update("UPDATE USER_ACCOUNT SET password_hash = ? WHERE user_id LIKE 'inv-%'", hash);
        jdbc.update("""
                INSERT INTO USER_ACCOUNT (user_id, username, password_hash, display_name, status)
                VALUES ('ord-unlinked', 'order-test-unlinked', ?, 'Khách chưa liên kết', 'ACTIVE')
                """, hash);
        jdbc.update("INSERT INTO USER_ROLE (user_id, role_id) VALUES ('ord-unlinked', 'inv-role-customer')");
        jdbc.update("""
                INSERT INTO ORDERS (order_id, order_number, customer_id, ordered_at, status, source, grand_total)
                VALUES ('ord-special', ?, 'inv-customer-b', '2026-11-26 09:00:00.123456',
                        'PENDING_PAYMENT', 'ORDER_LOOKUP_TEST', 9007199254740993.17)
                """, SPECIAL);
        jdbc.update("""
                INSERT INTO ORDER_STATUS_HISTORY (order_id, from_status, to_status, reason, changed_by_type, created_at)
                VALUES ('inv-order-combo', NULL, 'PAID', 'Đã thu tiền', 'SYSTEM', '2026-11-27 02:50:00'),
                       ('inv-order-combo', 'PAID', 'COMPLETED', 'Ghi chú nội bộ', 'SYSTEM', '2026-11-27 02:50:00')
                """);
        jdbc.update("UPDATE PRODUCT SET name = 'New catalog name', current_price = 1 WHERE product_id = 'inv-laptop'");
        jdbc.update("""
                INSERT INTO PRODUCT_IMAGE (image_id, product_id, image_url, display_order) VALUES
                    ('ord-laptop-extra', 'inv-laptop', '/uploads/products/laptop-extra.jpg', 2),
                    ('ord-laptop-primary', 'inv-laptop', '/uploads/products/laptop.png', 1),
                    ('ord-mouse-invalid', 'inv-mouse', 'https://example.test/mouse.png', 1)
                """);
        admin = login("invoice-test-admin");
        customerA = login("invoice-test-a");
        customerB = login("invoice-test-b");
        unlinked = login("order-test-unlinked");
    }

    @Test
    void requiresAuthenticationAndRoleBeforeValidatingParameters() throws Exception {
        for (String path : List.of(ADMIN, ADMIN + "/detail", MINE, MINE + "/detail")) {
            var response = get(path + "?unknown=1", null);
            error(response, 401, "AUTHENTICATION_REQUIRED");
            assertEquals("Bearer", response.headers().firstValue("WWW-Authenticate").orElseThrow());
        }
        for (String path : List.of(ADMIN, ADMIN + "/detail")) {
            error(get(path + "?unknown=1", customerA), 403, "ACCESS_DENIED");
        }
        for (String path : List.of(MINE, MINE + "/detail")) {
            error(get(path + "?unknown=1", admin), 403, "ACCESS_DENIED");
        }
        error(get(MINE + "/unknown", customerA), 403, "ACCESS_DENIED");
        error(request("POST", MINE, null, customerA), 403, "ACCESS_DENIED");
    }

    @Test
    void scopesBothCountAndDetailToTheSignedInCustomer() throws Exception {
        var first = data(get(MINE + "?size=1", customerA), 200);
        assertEquals("2", first.path("totalElements").asString());
        assertEquals(UNPAID, first.at("/items/0/orderNumber").asString());
        assertEquals(COMBO, data(get(MINE + "?page=1&size=1", customerA), 200).at("/items/0/orderNumber").asString());
        assertTrue(first.at("/items/0/customerId").isMissingNode());
        assertTrue(first.at("/items/0/paymentStatus").isMissingNode());

        var other = data(get(MINE + "?orderNumber=" + CANCELLED, customerA), 200);
        assertEquals("0", other.path("totalElements").asString());
        assertTrue(other.path("items").isEmpty());
        assertEquals("0", data(get(MINE + "?status=CANCELLED", customerA), 200).path("totalElements").asString());
        assertEquals("1", data(get(MINE + "?status=CANCELLED", customerB), 200).path("totalElements").asString());
        var absent = error(get(detail(MINE, "ABSENT"), customerA), 404, "RESOURCE_NOT_FOUND");
        var foreign = error(get(detail(MINE, CANCELLED), customerA), 404, "RESOURCE_NOT_FOUND");
        assertEquals(absent.path("message"), foreign.path("message"));
        assertEquals(absent.path("details"), foreign.path("details"));
        error(get(detail(MINE, PLAIN), customerA), 404, "RESOURCE_NOT_FOUND");
        error(get(detail(MINE, COMBO), customerB), 404, "RESOURCE_NOT_FOUND");
        assertEquals("0", data(get(MINE, unlinked), 200).path("totalElements").asString());
        error(get(detail(MINE, COMBO), unlinked), 404, "RESOURCE_NOT_FOUND");
    }

    @Test
    void usesStablePaginationAndMatchesTheWholeOrderNumber() throws Exception {
        var page = data(get(ADMIN + "?size=2", admin), 200);
        assertEquals("5", page.path("totalElements").asString());
        assertEquals(UNPAID, page.at("/items/0/orderNumber").asString());
        assertEquals(PLAIN, page.at("/items/1/orderNumber").asString());
        var second = data(get(ADMIN + "?page=1&size=2", admin), 200);
        assertEquals(COMBO, second.at("/items/0/orderNumber").asString());
        assertEquals("PAID", second.at("/items/0/paymentStatus").asString());
        assertEquals(CANCELLED, second.at("/items/1/orderNumber").asString());
        var exact = data(get(ADMIN + "?status=COMPLETED&orderNumber=%20demo-combo-01%20", admin), 200);
        assertEquals("1", exact.path("totalElements").asString());
        assertEquals(COMBO, exact.at("/items/0/orderNumber").asString());
        assertEquals("inv-customer-a", exact.at("/items/0/customerId").asString());
        assertEquals("0", data(get(ADMIN + "?orderNumber=DEMO-COMBO", admin), 200).path("totalElements").asString());
        assertEquals("0", data(get(ADMIN + "?orderNumber=DEMO%25", admin), 200).path("totalElements").asString());
        var beyond = data(get(ADMIN + "?page=2147483647&size=1", admin), 200);
        assertTrue(beyond.path("items").isEmpty());
        assertEquals("5", beyond.path("totalElements").asString());
    }

    @Test
    void readsOrderSnapshotsAndSeparatesAdminHistoryFromCustomerDetail() throws Exception {
        var owner = data(get(detail(MINE, COMBO), customerA), 200);
        assertEquals("2026-11-27T01:30:00Z", owner.path("orderedAt").asString());
        assertEquals("2026-11-27T02:50:00Z", owner.path("completedAt").asString());
        assertEquals("LAP-DEMO", owner.at("/items/0/sku").asString());
        assertEquals("Laptop thử nghiệm", owner.at("/items/0/productName").asString());
        assertEquals("1000000.00", owner.at("/items/0/listUnitPrice").asString());
        assertEquals("940000.00", owner.at("/items/0/lineTotal").asString());
        assertEquals(2, owner.path("items").size());
        assertEquals("/uploads/products/laptop.png", owner.at("/items/0/imageUrl").asString());
        assertTrue(owner.at("/items/1/imageUrl").isNull());
        assertEquals("Combo thử nghiệm", owner.at("/items/1/comboName").asString());
        assertEquals("100000.00", owner.at("/appliedCombos/0/discountAmount").asString());
        assertEquals("1205000.00", owner.at("/totals/grandTotal").asString());
        assertEquals("PAID", owner.at("/payment/status").asString());
        assertEquals("COD", owner.at("/payment/method").asString());
        assertTrue(owner.path("shippingAddress").isNull());
        for (String field : List.of("statusHistory", "customerId", "source", "orderId")) {
            assertTrue(owner.path(field).isMissingNode(), field);
        }

        var all = data(get(detail(ADMIN, COMBO), admin), 200);
        assertEquals("INVOICE_TEST", all.path("source").asString());
        assertEquals("inv-customer-a", all.path("customerId").asString());
        assertTrue(all.at("/items/0/imageUrl").isMissingNode());
        assertEquals("COMPLETED", all.at("/statusHistory/0/toStatus").asString());
        assertEquals("Ghi chú nội bộ", all.at("/statusHistory/0/reason").asString());
        assertEquals("PAID", all.at("/statusHistory/1/toStatus").asString());

        var plain = data(get(detail(ADMIN, PLAIN), admin), 200);
        assertEquals("530000.00", plain.at("/totals/grandTotal").asString());
        assertEquals("0000000000", plain.at("/shippingAddress/phone").asString());
        assertEquals("BANK_TRANSFER", plain.at("/payment/method").asString());
        assertTrue(plain.path("statusHistory").isEmpty());

        var unpaid = data(get(detail(MINE, UNPAID), customerA), 200);
        assertEquals("COMPLETED", unpaid.path("status").asString());
        assertTrue(unpaid.at("/items/0/imageUrl").isNull());
        assertTrue(unpaid.path("payment").isNull());
        assertTrue(unpaid.path("shippingAddress").isNull());
        assertTrue(unpaid.path("invoice").isNull());
    }

    @Test
    void preservesMoneyAndTimePrecisionForEncodedOrderNumbers() throws Exception {
        var order = data(get(detail(MINE, SPECIAL), customerB), 200);
        assertEquals(SPECIAL, order.path("orderNumber").asString());
        assertEquals("2026-11-26T09:00:00.123456Z", order.path("orderedAt").asString());
        assertEquals("9007199254740993.17", order.at("/totals/grandTotal").asString());
        assertTrue(order.path("completedAt").isNull());
        assertTrue(order.path("items").isArray());
        assertTrue(order.path("items").isEmpty());
        var page = data(get(MINE + "?orderNumber=" + encode(SPECIAL), customerB), 200);
        assertEquals(SPECIAL, page.at("/items/0/orderNumber").asString());
    }

    @Test
    void validatesQueryShapeAndBounds() throws Exception {
        for (String suffix : List.of("?unknown=1", "?page=0&page=1", "?page=-1", "?page=2147483648",
                "?page=2147483647&size=100", "?size=0", "?size=101", "?status=paid", "?status=",
                "?orderNumber=%20", "?orderNumber=%09A", "?orderNumber=" + "a".repeat(61),
                "/detail", "/detail?orderNumber=A&orderNumber=B", "/detail?orderNumber=A&status=PAID")) {
            error(get(ADMIN + suffix, admin), 400, "VALIDATION_FAILED");
            error(get(MINE + suffix, customerA), 400, "VALIDATION_FAILED");
        }
    }

    @Test
    void findsTheInvoiceIssuedThroughTheExistingInvoiceRoutes() throws Exception {
        var preview = data(get(ADMIN + "/invoice-preview?orderNumber=" + COMBO, admin), 200);
        assertTrue(preview.path("eligible").asBoolean());
        var body = "{\"previewVersion\":\"" + preview.path("previewVersion").asString() + "\"}";
        var invoice = data(request("POST", ADMIN + "/inv-order-combo/invoice", body, admin), 201);
        String id = invoice.path("invoiceId").asString();
        var adminLink = data(get(detail(ADMIN, COMBO), admin), 200).path("invoice");
        var ownerLink = data(get(detail(MINE, COMBO), customerA), 200).path("invoice");
        assertEquals(id, adminLink.path("invoiceId").asString());
        assertEquals(invoice.path("invoiceNumber"), adminLink.path("invoiceNumber"));
        assertEquals(adminLink, ownerLink);
        assertEquals(invoice, data(get("/api/v1/me/invoices/" + id, customerA), 200));
        error(get("/api/v1/me/invoices/" + id, customerB), 404, "RESOURCE_NOT_FOUND");
    }

    private String login(String username) {
        return sessions.login(username, PASSWORD).response().accessToken();
    }

    private static String detail(String base, String orderNumber) {
        return base + "/detail?orderNumber=" + encode(orderNumber);
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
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
