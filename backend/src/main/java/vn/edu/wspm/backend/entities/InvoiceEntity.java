package vn.edu.wspm.backend.entities;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Locale;
import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.Immutable;

@Entity
@Immutable
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Table(name = "INVOICE")
public class InvoiceEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "invoice_id", nullable = false)
    private Long invoiceId;

    @Column(name = "order_id", nullable = false, length = 40)
    private String orderId;

    @Column(name = "customer_id", nullable = false, length = 40)
    private String customerId;

    @Column(name = "issued_by_user_id", nullable = false, length = 40)
    private String issuedByUserId;

    @Column(name = "issued_at", nullable = false)
    private Instant issuedAt;

    @Column(name = "order_number_snapshot", nullable = false, length = 60)
    private String orderNumberSnapshot;

    @Column(name = "seller_name_snapshot", nullable = false, length = 160)
    private String sellerNameSnapshot;

    @Column(name = "seller_address_snapshot", nullable = false, length = 1200)
    private String sellerAddressSnapshot;

    @Column(name = "buyer_name_snapshot", nullable = false, length = 160)
    private String buyerNameSnapshot;

    @Column(name = "buyer_address_snapshot", nullable = false, length = 1200)
    private String buyerAddressSnapshot;

    @Column(name = "buyer_address_type", nullable = false, length = 16)
    private String buyerAddressType;

    @Column(name = "currency_code", nullable = false, length = 3)
    private String currencyCode;

    @Column(name = "list_subtotal", nullable = false, precision = 19, scale = 2)
    private BigDecimal listSubtotal;

    @Column(name = "combo_discount_total", nullable = false, precision = 19, scale = 2)
    private BigDecimal comboDiscountTotal;

    @Column(name = "other_discount_total", nullable = false, precision = 19, scale = 2)
    private BigDecimal otherDiscountTotal;

    @Column(name = "shipping_fee", nullable = false, precision = 19, scale = 2)
    private BigDecimal shippingFee;

    @Column(name = "tax_total", nullable = false, precision = 19, scale = 2)
    private BigDecimal taxTotal;

    @Column(name = "grand_total", nullable = false, precision = 19, scale = 2)
    private BigDecimal grandTotal;

    @Column(name = "payment_method", nullable = false, length = 32)
    private String paymentMethod;

    @Column(name = "paid_amount", nullable = false, precision = 19, scale = 2)
    private BigDecimal paidAmount;

    @Column(name = "paid_at", nullable = false)
    private Instant paidAt;

    @Builder
    private InvoiceEntity(
            String orderId, String customerId, String issuedByUserId, Instant issuedAt,
            String orderNumberSnapshot, String sellerNameSnapshot, String sellerAddressSnapshot,
            String buyerNameSnapshot, String buyerAddressSnapshot, String buyerAddressType,
            String currencyCode, BigDecimal listSubtotal, BigDecimal comboDiscountTotal,
            BigDecimal otherDiscountTotal, BigDecimal shippingFee, BigDecimal taxTotal,
            BigDecimal grandTotal, String paymentMethod, BigDecimal paidAmount, Instant paidAt) {
        this.orderId = orderId;
        this.customerId = customerId;
        this.issuedByUserId = issuedByUserId;
        this.issuedAt = issuedAt;
        this.orderNumberSnapshot = orderNumberSnapshot;
        this.sellerNameSnapshot = sellerNameSnapshot;
        this.sellerAddressSnapshot = sellerAddressSnapshot;
        this.buyerNameSnapshot = buyerNameSnapshot;
        this.buyerAddressSnapshot = buyerAddressSnapshot;
        this.buyerAddressType = buyerAddressType;
        this.currencyCode = currencyCode;
        this.listSubtotal = listSubtotal;
        this.comboDiscountTotal = comboDiscountTotal;
        this.otherDiscountTotal = otherDiscountTotal;
        this.shippingFee = shippingFee;
        this.taxTotal = taxTotal;
        this.grandTotal = grandTotal;
        this.paymentMethod = paymentMethod;
        this.paidAmount = paidAmount;
        this.paidAt = paidAt;
    }

    public String getInvoiceNumber() {
        if (invoiceId == null) {
            throw new IllegalStateException("Invoice number requires a generated ID.");
        }
        return String.format(Locale.ROOT, "HD-%08d", invoiceId);
    }
}
