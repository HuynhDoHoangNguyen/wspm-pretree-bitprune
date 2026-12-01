package vn.edu.wspm.backend.services.order;

import static vn.edu.wspm.backend.dto.order.OrderLookupResponse.*;
import static vn.edu.wspm.backend.repositories.OrderLookupRepository.Filters;

import java.util.Objects;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.wspm.backend.exception.ApplicationException;
import vn.edu.wspm.backend.exception.ErrorCode;
import vn.edu.wspm.backend.repositories.OrderLookupRepository;

@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ, timeout = 10)
public class OrderLookupService {
    private static final Logger log = LoggerFactory.getLogger(OrderLookupService.class);
    private final OrderLookupRepository orders;

    public OrderLookupService(OrderLookupRepository orders) {
        this.orders = orders;
    }

    public Page<AdminSummary> listAdmin(Filters filters) {
        log.debug("Listing admin orders: page={}, size={}", filters.page(), filters.size());
        var result = orders.list(filters, null);
        return new Page<>(filters.page(), filters.size(), Long.toString(result.total()),
                result.rows().stream().map(row -> new AdminSummary(row.orderNumber(), row.orderedAt(),
                        row.customerId(), row.status(), row.paymentStatus(), row.grandTotal(), row.currencyCode()))
                        .toList());
    }

    public Page<CustomerSummary> listCustomer(Filters filters, String userId) {
        log.debug("Listing owned orders: page={}, size={}", filters.page(), filters.size());
        var result = orders.list(filters, Objects.requireNonNull(userId));
        return new Page<>(filters.page(), filters.size(), Long.toString(result.total()),
                result.rows().stream().map(row -> new CustomerSummary(row.orderNumber(), row.orderedAt(),
                        row.status(), row.grandTotal(), row.currencyCode())).toList());
    }

    public AdminDetail detailAdmin(String orderNumber) {
        var row = detail(orderNumber, null);
        return new AdminDetail(row.orderNumber(), row.orderedAt(), row.status(), row.completedAt(), row.source(),
                row.customerId(), orders.items(row.orderId()), orders.combos(row.orderId()), row.totals(),
                row.shippingAddress(), row.payment(), row.invoice(), orders.history(row.orderId()));
    }

    public CustomerDetail detailCustomer(String orderNumber, String userId) {
        var row = detail(orderNumber, Objects.requireNonNull(userId));
        return new CustomerDetail(row.orderNumber(), row.orderedAt(), row.status(), row.completedAt(),
                orders.customerItems(row.orderId()), orders.combos(row.orderId()), row.totals(),
                row.shippingAddress(), row.payment(), row.invoice());
    }

    private OrderLookupRepository.DetailRow detail(String orderNumber, String owner) {
        log.debug("Reading order detail: ownerScoped={}", owner != null);
        return orders.find(orderNumber, owner)
                .orElseThrow(() -> new ApplicationException(ErrorCode.RESOURCE_NOT_FOUND));
    }
}
