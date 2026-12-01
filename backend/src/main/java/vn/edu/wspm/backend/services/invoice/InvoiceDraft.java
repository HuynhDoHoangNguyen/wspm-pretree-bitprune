package vn.edu.wspm.backend.services.invoice;

import static java.math.BigDecimal.ZERO;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Document;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Line;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Party;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Payment;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Reason;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Totals;
import vn.edu.wspm.backend.repositories.invoice.InvoiceOrderRepository.Address;
import vn.edu.wspm.backend.repositories.invoice.InvoiceOrderRepository.Combo;
import vn.edu.wspm.backend.repositories.invoice.InvoiceOrderRepository.Source;

record InvoiceDraft(Document document, List<Reason> reasons) {
    private static final Set<String> METHODS = Set.of("COD", "BANK_TRANSFER", "E_WALLET", "CARD");

    static InvoiceDraft evaluate(Source source, Party seller) {
        var order = source.order();
        var payment = source.payment();
        var address = source.address();
        var reasons = new ArrayList<Reason>();
        if (!"COMPLETED".equals(order.status()) || order.completedAt() == null) {
            reasons.add(new Reason("ORDER_NOT_COMPLETED", "Đơn hàng chưa hoàn tất."));
        }
        if (order.total().signum() <= 0) {
            reasons.add(new Reason("ORDER_TOTAL_NOT_POSITIVE", "Tổng phải trả phải lớn hơn 0."));
        }
        if (!order.currency().matches("[A-Z]{3}")) {
            reasons.add(new Reason("ORDER_CURRENCY_INVALID", "Mã tiền tệ của đơn hàng không hợp lệ."));
        }
        if (!text(seller.name(), 160) || !text(seller.address(), 1200)) {
            reasons.add(new Reason("SELLER_DETAILS_MISSING", "Chưa cấu hình đầy đủ thông tin cửa hàng."));
        }
        Party buyer = buyer(address);
        if (buyer == null) {
            reasons.add(new Reason("BUYER_ADDRESS_MISSING", "Địa chỉ người mua thiếu thông tin bắt buộc."));
        }
        checkPayment(source, reasons);

        var combos = new HashMap<String, Combo>();
        source.combos().forEach(combo -> combos.put(combo.id(), combo));
        if (source.lines().isEmpty()) {
            reasons.add(new Reason("ORDER_ITEMS_MISSING", "Đơn hàng chưa có dòng sản phẩm."));
        } else if (!validTotals(source, combos)) {
            reasons.add(new Reason("ORDER_TOTALS_INCONSISTENT", "Dòng sản phẩm, giảm giá hoặc tổng tiền không khớp."));
        }

        var lines = new ArrayList<Line>();
        for (var line : source.lines()) {
            var combo = line.comboId() == null ? null : combos.get(line.comboId());
            lines.add(new Line(lines.size() + 1, line.sku(), line.name(), combo == null ? null : combo.name(),
                    line.quantity(), money(line.price()), money(line.discount()), money(line.total())));
        }
        var totals = new Totals(order.currency(), money(order.subtotal()), money(order.comboDiscount()),
                money(order.otherDiscount()), money(order.shipping()), money(order.tax()), money(order.total()));
        var shownPayment = payment == null ? null : new Payment(payment.method(), money(payment.paid()), payment.paidAt());
        return new InvoiceDraft(new Document(order.number(), seller, buyer, address == null ? null : address.type(),
                totals, shownPayment, List.copyOf(lines)), List.copyOf(reasons));
    }

    private static Party buyer(Address address) {
        if (address == null || !text(address.name(), 160) || !text(address.line(), 500)
                || !text(address.ward(), 160) || !text(address.district(), 160)
                || !text(address.province(), 160) || !text(address.country(), 2)) {
            return null;
        }
        String formatted = Stream.of(address.line(), address.ward(), address.district(), address.province(),
                        address.postalCode(), address.country())
                .filter(Objects::nonNull).map(String::strip).filter(value -> !value.isEmpty())
                .collect(Collectors.joining(", "));
        return new Party(address.name().strip(), formatted);
    }

    private static void checkPayment(Source source, List<Reason> reasons) {
        var payment = source.payment();
        if (payment != null && (payment.refunded().signum() > 0
                || Set.of("PARTIALLY_REFUNDED", "REFUNDED").contains(payment.status()))) {
            reasons.add(new Reason("PAYMENT_REFUNDED", "Đơn hàng đã hoàn tiền."));
        } else if (payment == null || !"PAID".equals(payment.status()) || payment.paidAt() == null
                || !METHODS.contains(payment.method())) {
            reasons.add(new Reason("PAYMENT_UNCONFIRMED", "Chưa xác nhận thu tiền."));
        } else if (!source.order().currency().equals(payment.currency())
                || !equal(source.order().total(), payment.paid())) {
            reasons.add(new Reason("PAYMENT_MISMATCH", "Số tiền đã thu hoặc loại tiền không khớp với đơn hàng."));
        }
    }

    private static boolean validTotals(Source source, Map<String, Combo> combos) {
        var order = source.order();
        var allocations = new HashMap<String, BigDecimal>();
        BigDecimal subtotal = ZERO;
        BigDecimal discounts = ZERO;
        BigDecimal net = ZERO;
        for (var line : source.lines()) {
            if (!text(line.sku(), 80) || !text(line.name(), 200) || line.quantity() <= 0
                    || line.price().signum() < 0 || line.discount().signum() < 0 || line.total().signum() < 0) {
                return false;
            }
            var gross = line.price().multiply(BigDecimal.valueOf(line.quantity()));
            if (!equal(gross.subtract(line.discount()), line.total())) {
                return false;
            }
            if (line.comboId() == null) {
                if (line.discount().signum() != 0) {
                    return false;
                }
            } else {
                if (!combos.containsKey(line.comboId())) {
                    return false;
                }
                allocations.merge(line.comboId(), line.discount(), BigDecimal::add);
            }
            subtotal = subtotal.add(gross);
            discounts = discounts.add(line.discount());
            net = net.add(line.total());
        }
        if (combos.values().stream().anyMatch(combo -> !text(combo.name(), 255)
                || !order.currency().equals(combo.currency()) || !allocations.containsKey(combo.id())
                || !equal(combo.discount(), allocations.get(combo.id())))) {
            return false;
        }
        return equal(order.subtotal(), subtotal) && equal(order.comboDiscount(), discounts)
                && equal(order.total(), net.subtract(order.otherDiscount()).add(order.shipping()).add(order.tax()));
    }

    private static boolean equal(BigDecimal left, BigDecimal right) {
        return left.compareTo(right) == 0;
    }

    private static boolean text(String value, int max) {
        return value != null && !value.isBlank() && value.codePointCount(0, value.length()) <= max;
    }

    static String money(BigDecimal value) {
        return value.toPlainString();
    }
}
