package vn.edu.wspm.backend.services.invoice;

import static java.math.BigDecimal.ZERO;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Party;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Reason;
import vn.edu.wspm.backend.repositories.invoice.InvoiceOrderRepository.Address;
import vn.edu.wspm.backend.repositories.invoice.InvoiceOrderRepository.Line;
import vn.edu.wspm.backend.repositories.invoice.InvoiceOrderRepository.Order;
import vn.edu.wspm.backend.repositories.invoice.InvoiceOrderRepository.Payment;
import vn.edu.wspm.backend.repositories.invoice.InvoiceOrderRepository.Source;

class InvoiceDraftTest {
    private static final Instant PAID = Instant.parse("2026-11-27T02:45:00Z");

    @Test
    void requiresSellerConfigurationBeforeIssuing() {
        var blocked = InvoiceDraft.evaluate(source("VND"), new Party("", ""));
        assertEquals(List.of("SELLER_DETAILS_MISSING"), blocked.reasons().stream().map(Reason::code).toList());
        assertTrue(InvoiceDraft.evaluate(source("VND"), new Party("Cửa hàng", "Địa chỉ")).reasons().isEmpty());
    }

    @Test
    void rejectsAMalformedCurrencyEvenWhenPaymentUsesTheSameValue() {
        var draft = InvoiceDraft.evaluate(source("VN"), new Party("Cửa hàng", "Địa chỉ"));
        assertEquals(List.of("ORDER_CURRENCY_INVALID"), draft.reasons().stream().map(Reason::code).toList());
    }

    private static Source source(String currency) {
        var total = new BigDecimal("500000.00");
        var order = new Order("order", "ORDER-001", "customer", "COMPLETED", PAID, currency,
                total, ZERO, ZERO, ZERO, ZERO, total);
        var payment = new Payment("payment", "COD", "PAID", currency, total, ZERO, PAID);
        var address = new Address("BILLING", "Người mua", "20 Đường Mẫu", "Phường Mẫu",
                "Quận Mẫu", "TP. Hồ Chí Minh", null, "VN");
        var line = new Line(BigInteger.ONE, null, "TEST", "Sản phẩm", 1, total, ZERO, total);
        return new Source(order, payment, address, List.of(), List.of(line));
    }
}
