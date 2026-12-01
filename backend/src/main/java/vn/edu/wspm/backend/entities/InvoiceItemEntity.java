package vn.edu.wspm.backend.entities;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.math.BigInteger;
import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.Immutable;

@Entity
@Immutable
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Table(name = "INVOICE_ITEM")
public class InvoiceItemEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "invoice_item_id", nullable = false)
    private Long invoiceItemId;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "invoice_id", nullable = false)
    private InvoiceEntity invoice;

    @Column(name = "source_order_item_id", nullable = false, precision = 20, scale = 0)
    private BigInteger sourceOrderItemId;

    @Column(name = "line_position", nullable = false)
    private int linePosition;

    @Column(name = "sku_snapshot", nullable = false, length = 80)
    private String skuSnapshot;

    @Column(name = "product_name_snapshot", nullable = false, length = 200)
    private String productNameSnapshot;

    @Column(name = "combo_name_snapshot", length = 255)
    private String comboNameSnapshot;

    @Column(name = "quantity", nullable = false)
    private long quantity;

    @Column(name = "list_unit_price", nullable = false, precision = 19, scale = 2)
    private BigDecimal listUnitPrice;

    @Column(name = "allocated_discount_amount", nullable = false, precision = 19, scale = 2)
    private BigDecimal allocatedDiscountAmount;

    @Column(name = "line_total", nullable = false, precision = 19, scale = 2)
    private BigDecimal lineTotal;

    @Builder
    private InvoiceItemEntity(
            InvoiceEntity invoice, BigInteger sourceOrderItemId, int linePosition, String skuSnapshot,
            String productNameSnapshot, String comboNameSnapshot, long quantity,
            BigDecimal listUnitPrice, BigDecimal allocatedDiscountAmount, BigDecimal lineTotal) {
        this.invoice = invoice;
        this.sourceOrderItemId = sourceOrderItemId;
        this.linePosition = linePosition;
        this.skuSnapshot = skuSnapshot;
        this.productNameSnapshot = productNameSnapshot;
        this.comboNameSnapshot = comboNameSnapshot;
        this.quantity = quantity;
        this.listUnitPrice = listUnitPrice;
        this.allocatedDiscountAmount = allocatedDiscountAmount;
        this.lineTotal = lineTotal;
    }
}
