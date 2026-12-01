package vn.edu.wspm.backend.dto.order;

import java.time.Instant;
import java.util.List;

public final class OrderLookupResponse {
    private OrderLookupResponse() {}

    public record Page<T>(int page, int size, String totalElements, List<T> items) {}

    public record AdminSummary(String orderNumber, Instant orderedAt, String customerId, String status,
            String paymentStatus, String grandTotal, String currencyCode) {}

    public record CustomerSummary(String orderNumber, Instant orderedAt, String status,
            String grandTotal, String currencyCode) {}

    public record AdminDetail(String orderNumber, Instant orderedAt, String status, Instant completedAt,
            String source, String customerId, List<Item> items, List<AppliedCombo> appliedCombos, Totals totals,
            ShippingAddress shippingAddress, Payment payment, Invoice invoice, List<StatusChange> statusHistory) {}

    public record CustomerDetail(String orderNumber, Instant orderedAt, String status, Instant completedAt,
            List<CustomerItem> items, List<AppliedCombo> appliedCombos, Totals totals, ShippingAddress shippingAddress,
            Payment payment, Invoice invoice) {}

    public record Item(String sku, String productName, long quantity, String listUnitPrice,
            String allocatedDiscountAmount, String lineTotal, String comboName) {}

    public record CustomerItem(String sku, String productName, long quantity, String listUnitPrice,
            String allocatedDiscountAmount, String lineTotal, String comboName, String imageUrl) {}

    public record AppliedCombo(String comboName, String discountAmount, String currencyCode) {}

    public record Totals(String listSubtotal, String comboDiscountTotal, String otherDiscountTotal,
            String shippingFee, String taxTotal, String grandTotal, String currencyCode) {}

    public record ShippingAddress(String recipientName, String phone, String addressLine, String wardName,
            String districtName, String provinceName, String postalCode, String countryCode) {}

    public record Payment(String method, String status, String currencyCode, String paidAmount,
            String refundedAmount, Instant paidAt) {}

    public record Invoice(String invoiceId, String invoiceNumber) {}

    public record StatusChange(String fromStatus, String toStatus, Instant changedAt, String reason) {}
}
