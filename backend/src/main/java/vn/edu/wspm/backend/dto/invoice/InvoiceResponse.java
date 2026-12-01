package vn.edu.wspm.backend.dto.invoice;

import java.time.Instant;
import java.util.List;

public final class InvoiceResponse {
    private InvoiceResponse() {}

    public record Summary(String invoiceId, String invoiceNumber, String orderNumber, Instant issuedAt,
            String currencyCode, String grandTotal) {}

    public record Page(int page, int size, String totalElements, List<Summary> items) {}

    public record Detail(String invoiceId, String invoiceNumber, Instant issuedAt, Document document) {}

    public record Preview(String orderId, String orderNumber, boolean eligible, String previewVersion,
            List<Reason> reasons, Document document, Summary existingInvoice) {}

    public record Reason(String code, String message) {}

    public record Document(String orderNumber, Party seller, Party buyer, String buyerAddressType,
            Totals totals, Payment payment, List<Line> items) {}

    public record Party(String name, String address) {}

    public record Totals(String currencyCode, String listSubtotal, String comboDiscountTotal,
            String otherDiscountTotal, String shippingFee, String taxTotal, String grandTotal) {}

    public record Payment(String method, String paidAmount, Instant paidAt) {}

    public record Line(int position, String sku, String productName, String comboName, long quantity,
            String listUnitPrice, String allocatedDiscountAmount, String lineTotal) {}
}
