package vn.edu.wspm.backend.controllers.api.v1.invoice;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.URI;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectReader;
import tools.jackson.databind.json.JsonMapper;
import vn.edu.wspm.backend.common.api.ApiResponse;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Detail;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Page;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Preview;
import vn.edu.wspm.backend.exception.ApplicationException;
import vn.edu.wspm.backend.exception.ErrorCode;
import vn.edu.wspm.backend.repositories.invoice.InvoiceRepository.Filters;
import vn.edu.wspm.backend.services.invoice.InvoiceService;
import vn.edu.wspm.backend.web.auth.AdminPrincipalResolver;
import vn.edu.wspm.backend.web.auth.SharedRequestAuthenticator;
import vn.edu.wspm.backend.web.common.ApiErrorWriter;
import vn.edu.wspm.backend.web.common.RequestChecks;
import vn.edu.wspm.backend.web.common.RequestIdFilter;

@RestController
@RequiredArgsConstructor
public class InvoiceController {
    private static final String ADMIN_INVOICES = "/api/v1/admin/invoices";
    private static final String CUSTOMER_INVOICES = "/api/v1/me/invoices";
    private static final Set<String> ADMIN_FILTERS = Set.of("page", "size", "invoiceNumber", "orderNumber", "from", "to");
    private static final Set<String> CUSTOMER_FILTERS = Set.of("page", "size");
    private static final ObjectReader JSON = JsonMapper.builder().build().reader()
            .with(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY, DeserializationFeature.FAIL_ON_TRAILING_TOKENS);
    private static final Instant MIN_TIMESTAMP = LocalDateTime.of(1000, 1, 1, 0, 0).toInstant(ZoneOffset.UTC);
    private static final Instant MAX_TIMESTAMP = LocalDateTime.of(9999, 12, 31, 23, 59, 59, 999999000)
            .toInstant(ZoneOffset.UTC);

    private final InvoiceService service;
    private final AdminPrincipalResolver admin;
    private final SharedRequestAuthenticator auth;

    @GetMapping(value = "/api/v1/admin/orders/invoice-preview", produces = MediaType.APPLICATION_JSON_VALUE)
    public ApiResponse<Preview> preview(@RequestParam MultiValueMap<String, String> query,
            HttpServletRequest request, HttpServletResponse response) {
        admin.require(request);
        allowed(query, Set.of("orderNumber"));
        return reply(request, response, service.preview(text(query.getFirst("orderNumber"), "orderNumber", 60)));
    }

    @PostMapping(value = "/api/v1/admin/orders/{orderId}/invoice", consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<ApiResponse<Detail>> issue(@PathVariable("orderId") String orderId, HttpServletRequest request,
            HttpServletResponse response) throws IOException {
        String adminId = admin.require(request).userId();
        RequestChecks.requireSingleQueryParameters(request, Set.of(), "This endpoint does not accept query parameters.");
        var result = service.issue(text(orderId, "orderId", 40), previewVersion(request), adminId);
        var body = reply(request, response, result.detail());
        return result.created()
                ? ResponseEntity.created(URI.create(ADMIN_INVOICES + "/" + result.detail().invoiceId())).body(body)
                : ResponseEntity.ok(body);
    }

    @GetMapping(value = ADMIN_INVOICES, produces = MediaType.APPLICATION_JSON_VALUE)
    public ApiResponse<Page> adminList(@RequestParam MultiValueMap<String, String> query, HttpServletRequest request,
            HttpServletResponse response) {
        admin.require(request);
        return reply(request, response, service.listAdmin(filters(query, ADMIN_FILTERS)));
    }

    @GetMapping(value = ADMIN_INVOICES + "/{invoiceId}", produces = MediaType.APPLICATION_JSON_VALUE)
    public ApiResponse<Detail> adminDetail(@PathVariable("invoiceId") String invoiceId, HttpServletRequest request,
            HttpServletResponse response) {
        admin.require(request);
        RequestChecks.requireSingleQueryParameters(request, Set.of(), "This endpoint does not accept query parameters.");
        return reply(request, response, service.detailAdmin(id(invoiceId, "invoiceId")));
    }

    @GetMapping(value = CUSTOMER_INVOICES, produces = MediaType.APPLICATION_JSON_VALUE)
    public ApiResponse<Page> customerList(@RequestParam MultiValueMap<String, String> query, HttpServletRequest request,
            HttpServletResponse response) {
        String owner = customer(request, response);
        return reply(request, response, service.listCustomer(filters(query, CUSTOMER_FILTERS), owner));
    }

    @GetMapping(value = CUSTOMER_INVOICES + "/{invoiceId}", produces = MediaType.APPLICATION_JSON_VALUE)
    public ApiResponse<Detail> customerDetail(@PathVariable("invoiceId") String invoiceId, HttpServletRequest request,
            HttpServletResponse response) {
        String owner = customer(request, response);
        RequestChecks.requireSingleQueryParameters(request, Set.of(), "This endpoint does not accept query parameters.");
        return reply(request, response, service.detailCustomer(id(invoiceId, "invoiceId"), owner));
    }

    private String customer(HttpServletRequest request, HttpServletResponse response) {
        try {
            var identity = auth.authenticate(request);
            if (!identity.roles().contains("CUSTOMER")) {
                throw new ApplicationException(ErrorCode.ACCESS_DENIED);
            }
            return identity.userId();
        } catch (ApplicationException denied) {
            if (denied.errorCode() == ErrorCode.AUTHENTICATION_REQUIRED) {
                response.setHeader(HttpHeaders.WWW_AUTHENTICATE, "Bearer");
            }
            throw denied;
        }
    }

    private static <T> ApiResponse<T> reply(HttpServletRequest request, HttpServletResponse response, T data) {
        ApiErrorWriter.headers(request, response);
        return ApiResponse.success(data, RequestIdFilter.requestId(request));
    }

    private static String previewVersion(HttpServletRequest request) throws IOException {
        byte[] bytes = request.getInputStream().readNBytes(1025);
        if (bytes.length > 1024) {
            throw new ApplicationException(ErrorCode.PAYLOAD_TOO_LARGE, "Invoice confirmation body is too large.");
        }
        JsonNode body;
        try {
            body = JSON.readTree(bytes);
        } catch (JacksonException invalid) {
            throw new ApplicationException(ErrorCode.MALFORMED_REQUEST);
        }
        if (body == null || !body.isObject() || body.size() != 1 || !body.has("previewVersion")
                || !body.get("previewVersion").isString()
                || !body.get("previewVersion").asString().matches("[0-9a-f]{64}")) {
            throw ApplicationException.invalid("previewVersion", "Supply exactly one preview version.");
        }
        return body.get("previewVersion").asString();
    }

    private static Filters filters(MultiValueMap<String, String> query, Set<String> names) {
        allowed(query, names);
        int page = integer(query.getFirst("page"), "page", 0);
        int size = integer(query.getFirst("size"), "size", 20);
        if (size < 1 || size > 100 || (long) page * size > Integer.MAX_VALUE) {
            throw ApplicationException.invalid("page", "Supply a supported page and size from 1 to 100.");
        }

        String orderNumber = query.getFirst("orderNumber");
        if (orderNumber != null) {
            orderNumber = text(orderNumber, "orderNumber", 60);
        }
        var from = timestamp(query.getFirst("from"), "from");
        var to = timestamp(query.getFirst("to"), "to");
        if (from != null && to != null && !from.isBefore(to)) {
            throw ApplicationException.invalid("to", "The end must be after the start.");
        }
        return new Filters(page, size, invoiceNumber(query.getFirst("invoiceNumber")), orderNumber, from, to);
    }

    private static void allowed(MultiValueMap<String, String> query, Set<String> names) {
        RequestChecks.requireAllowedQueryNames(query.keySet(), names, "UNKNOWN_FIELD", "Unsupported query parameter.");
        if (query.values().stream().anyMatch(values -> values.size() != 1)) {
            throw ApplicationException.invalid("query", "Supply each query parameter once.");
        }
    }

    private static String text(String value, String field, int max) {
        if (value == null || value.isBlank() || !value.equals(value.strip()) || value.codePointCount(0, value.length()) > max
                || value.chars().anyMatch(Character::isISOControl)) {
            throw ApplicationException.invalid(field, "Supply a valid identifier.");
        }
        return value;
    }

    private static int integer(String value, String field, int fallback) {
        if (value == null) return fallback;
        try {
            if (value.matches("0|[1-9][0-9]{0,9}")) return Integer.parseInt(value);
        } catch (NumberFormatException ignored) {
            // The error below describes the supported wire format.
        }
        throw ApplicationException.invalid(field, "Supply a nonnegative integer.");
    }

    private static long id(String value, String field) {
        try {
            if (value.matches("[1-9][0-9]{0,18}")) return Long.parseLong(value);
        } catch (NumberFormatException ignored) {
            // The error below describes the supported wire format.
        }
        throw ApplicationException.invalid(field, "Supply a positive invoice identifier.");
    }

    private static Long invoiceNumber(String number) {
        if (number == null) return null;
        if (number.matches("HD-(?:[0-9]{8}|[1-9][0-9]{8,18})")) {
            return id(number.substring(3).replaceFirst("^0+", ""), "invoiceNumber");
        }
        throw ApplicationException.invalid("invoiceNumber", "Supply a number such as HD-00000001.");
    }

    private static Instant timestamp(String value, String field) {
        if (value == null) return null;
        try {
            var instant = OffsetDateTime.parse(value).toInstant();
            if (!instant.isBefore(MIN_TIMESTAMP) && !instant.isAfter(MAX_TIMESTAMP) && instant.getNano() % 1000 == 0) {
                return instant;
            }
        } catch (DateTimeParseException ignored) {
            // Explicit offset is required by OffsetDateTime.
        }
        throw ApplicationException.invalid(field, "Supply a timestamp with offset and microsecond precision.");
    }
}
