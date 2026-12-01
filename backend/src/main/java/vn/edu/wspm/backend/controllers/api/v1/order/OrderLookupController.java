package vn.edu.wspm.backend.controllers.api.v1.order;

import static vn.edu.wspm.backend.dto.order.OrderLookupResponse.*;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.Set;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import vn.edu.wspm.backend.common.api.ApiResponse;
import vn.edu.wspm.backend.exception.ApplicationException;
import vn.edu.wspm.backend.exception.ErrorCode;
import vn.edu.wspm.backend.repositories.OrderLookupRepository.Filters;
import vn.edu.wspm.backend.services.order.OrderLookupService;
import vn.edu.wspm.backend.web.auth.AdminPrincipalResolver;
import vn.edu.wspm.backend.web.auth.SharedRequestAuthenticator;
import vn.edu.wspm.backend.web.common.ApiErrorWriter;
import vn.edu.wspm.backend.web.common.RequestChecks;
import vn.edu.wspm.backend.web.common.RequestIdFilter;

@RestController
public class OrderLookupController {
    private static final String ADMIN_ORDERS = "/api/v1/admin/orders";
    private static final String CUSTOMER_ORDERS = "/api/v1/me/orders";
    private static final Set<String> LIST_QUERY = Set.of("page", "size", "orderNumber", "status");
    private static final Set<String> DETAIL_QUERY = Set.of("orderNumber");
    private static final Set<String> STATUSES = Set.of("PENDING_PAYMENT", "PAID", "PROCESSING", "COMPLETED",
            "CANCELLED", "EXPIRED", "RETURNED", "REFUNDED");

    private final AdminPrincipalResolver admin;
    private final SharedRequestAuthenticator auth;
    private final OrderLookupService orders;

    public OrderLookupController(AdminPrincipalResolver admin, SharedRequestAuthenticator auth,
            OrderLookupService orders) {
        this.admin = admin;
        this.auth = auth;
        this.orders = orders;
    }

    @GetMapping(value = ADMIN_ORDERS, produces = MediaType.APPLICATION_JSON_VALUE)
    public ApiResponse<Page<AdminSummary>> adminList(HttpServletRequest request, HttpServletResponse response) {
        admin.require(request);
        return reply(request, response, orders.listAdmin(filters(request)));
    }

    @GetMapping(value = ADMIN_ORDERS + "/detail", produces = MediaType.APPLICATION_JSON_VALUE)
    public ApiResponse<AdminDetail> adminDetail(HttpServletRequest request, HttpServletResponse response) {
        admin.require(request);
        return reply(request, response, orders.detailAdmin(detailNumber(request)));
    }

    @GetMapping(value = CUSTOMER_ORDERS, produces = MediaType.APPLICATION_JSON_VALUE)
    public ApiResponse<Page<CustomerSummary>> customerList(HttpServletRequest request, HttpServletResponse response) {
        String owner = customer(request, response);
        return reply(request, response, orders.listCustomer(filters(request), owner));
    }

    @GetMapping(value = CUSTOMER_ORDERS + "/detail", produces = MediaType.APPLICATION_JSON_VALUE)
    public ApiResponse<CustomerDetail> customerDetail(HttpServletRequest request, HttpServletResponse response) {
        String owner = customer(request, response);
        return reply(request, response, orders.detailCustomer(detailNumber(request), owner));
    }

    private String customer(HttpServletRequest request, HttpServletResponse response) {
        try {
            var identity = auth.authenticate(request);
            if (!identity.roles().contains("CUSTOMER")) throw new ApplicationException(ErrorCode.ACCESS_DENIED);
            return identity.userId();
        } catch (ApplicationException denied) {
            if (denied.errorCode() == ErrorCode.AUTHENTICATION_REQUIRED) {
                response.setHeader(HttpHeaders.WWW_AUTHENTICATE, "Bearer");
            }
            throw denied;
        }
    }

    private static Filters filters(HttpServletRequest request) {
        RequestChecks.requireSingleQueryParameters(request, LIST_QUERY, "Supply supported query parameters once.");
        int page = nonnegative(request.getParameter("page"), "page", 0);
        int size = nonnegative(request.getParameter("size"), "size", 20);
        if (size < 1 || size > 100) throw ApplicationException.invalid("size", "Supply a size from 1 to 100.");
        if ((long) page * size > Integer.MAX_VALUE) {
            throw ApplicationException.invalid("page", "Supply a page within the supported range.");
        }
        String number = request.getParameter("orderNumber");
        String status = request.getParameter("status");
        if (status != null && !STATUSES.contains(status)) {
            throw ApplicationException.invalid("status", "Supply a supported order status.");
        }
        return new Filters(page, size, number == null ? null : orderNumber(number), status);
    }

    private static String detailNumber(HttpServletRequest request) {
        RequestChecks.requireSingleQueryParameters(request, DETAIL_QUERY, "Supply the order number once.");
        return orderNumber(request.getParameter("orderNumber"));
    }

    private static String orderNumber(String input) {
        if (input != null && input.codePoints().noneMatch(Character::isISOControl)) {
            String number = input.strip();
            if (!number.isEmpty() && number.codePointCount(0, number.length()) <= 60) return number;
        }
        throw ApplicationException.invalid("orderNumber", "Supply a valid order number.");
    }

    private static int nonnegative(String value, String field, int fallback) {
        if (value == null) return fallback;
        if (value.matches("0|[1-9][0-9]{0,9}")) {
            long number = Long.parseLong(value);
            if (number <= Integer.MAX_VALUE) return (int) number;
        }
        throw ApplicationException.invalid(field, "Supply a nonnegative integer within the supported range.");
    }

    private static <T> ApiResponse<T> reply(HttpServletRequest request, HttpServletResponse response, T data) {
        ApiErrorWriter.headers(request, response);
        return ApiResponse.success(data, RequestIdFilter.requestId(request));
    }
}
