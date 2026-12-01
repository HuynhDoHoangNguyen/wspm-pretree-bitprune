package vn.edu.wspm.backend.services.invoice;

import static vn.edu.wspm.backend.services.invoice.InvoiceDraft.money;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.SQLException;
import java.time.Clock;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Objects;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionTimedOutException;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;
import vn.edu.wspm.backend.common.api.FieldErrorDetail;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Detail;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Document;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Line;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Page;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Party;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Payment;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Preview;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Summary;
import vn.edu.wspm.backend.dto.invoice.InvoiceResponse.Totals;
import vn.edu.wspm.backend.entities.InvoiceEntity;
import vn.edu.wspm.backend.entities.InvoiceItemEntity;
import vn.edu.wspm.backend.exception.ApplicationException;
import vn.edu.wspm.backend.exception.ErrorCode;
import vn.edu.wspm.backend.repositories.invoice.InvoiceOrderRepository;
import vn.edu.wspm.backend.repositories.invoice.InvoiceOrderRepository.Source;
import vn.edu.wspm.backend.repositories.invoice.InvoiceRepository;
import vn.edu.wspm.backend.repositories.invoice.InvoiceRepository.Filters;

@Slf4j
@Service
public class InvoiceService {
    private final InvoiceOrderRepository orders;
    private final InvoiceRepository invoices;
    private final Clock clock;
    private final ObjectMapper mapper;
    private final Party seller;
    private final TransactionTemplate writes;

    public InvoiceService(InvoiceOrderRepository orders, InvoiceRepository invoices, Clock clock, ObjectMapper mapper,
            PlatformTransactionManager transactions, @Value("${invoice.seller-name:}") String sellerName,
            @Value("${invoice.seller-address:}") String sellerAddress) {
        this.orders = orders;
        this.invoices = invoices;
        this.clock = clock;
        this.mapper = mapper;
        this.seller = new Party(sellerName.strip(), sellerAddress.strip());
        writes = new TransactionTemplate(transactions);
        writes.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        writes.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
        writes.setTimeout(15);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ, timeout = 10)
    public Preview preview(String orderNumber) {
        var order = orders.findByNumber(orderNumber).orElseThrow(InvoiceService::notFound);
        var existing = invoices.findByOrder(order.id());
        if (existing.isPresent()) {
            return new Preview(order.id(), order.number(), false, null, List.of(), null, summary(existing.get()));
        }
        var source = orders.read(order, false);
        var draft = InvoiceDraft.evaluate(source, seller);
        boolean eligible = draft.reasons().isEmpty();
        return new Preview(order.id(), order.number(), eligible, eligible ? version(source) : null,
                draft.reasons(), draft.document(), null);
    }

    public Issuance issue(String orderId, String previewVersion, String adminId) {
        try {
            var result = Objects.requireNonNull(writes.execute(status -> issueLocked(orderId, previewVersion, adminId)));
            if (result.created()) {
                log.info("Invoice issued: invoiceId={}", result.detail().invoiceId());
            }
            return result;
        } catch (ApplicationException failure) {
            if (failure.status().value() == 409) {
                log.debug("Invoice issuance rejected: reason={}", failure.code());
            }
            throw failure;
        } catch (RuntimeException failure) {
            if (sqlError(failure, 1062)) {
                var existing = invoices.findByOrder(orderId);
                if (existing.isPresent()) {
                    return new Issuance(false, detail(existing.get()));
                }
            }
            if (failure instanceof PessimisticLockingFailureException || sqlError(failure, 1205)
                    || sqlError(failure, 1213)
                    || failure instanceof QueryTimeoutException || failure instanceof TransactionTimedOutException) {
                log.warn("Invoice issuance could not acquire source locks");
                throw new ApplicationException(ErrorCode.SERVICE_UNAVAILABLE);
            }
            // Persistence errors may contain SQL bound values. The shared handler sanitizes their stack traces.
            throw failure;
        }
    }

    private Issuance issueLocked(String orderId, String previewVersion, String adminId) {
        var order = orders.lockOrder(orderId).orElseThrow(InvoiceService::notFound);
        var existing = invoices.findByOrder(order.id());
        if (existing.isPresent()) {
            return new Issuance(false, detail(existing.get()));
        }

        var source = orders.read(order, true);
        var draft = InvoiceDraft.evaluate(source, seller);
        if (!draft.reasons().isEmpty()) {
            throw new ApplicationException(ErrorCode.INVOICE_NOT_ELIGIBLE, ErrorCode.INVOICE_NOT_ELIGIBLE.message(),
                    draft.reasons().stream().map(reason -> new FieldErrorDetail("order", reason.code(), reason.message()))
                            .toList());
        }
        if (!version(source).equals(previewVersion)) {
            throw new ApplicationException(ErrorCode.STALE_INVOICE_PREVIEW);
        }

        var document = draft.document();
        var payment = source.payment();
        var invoice = InvoiceEntity.builder().orderId(order.id()).customerId(order.customerId())
                .issuedByUserId(adminId).issuedAt(clock.instant().truncatedTo(ChronoUnit.MICROS))
                .orderNumberSnapshot(order.number()).sellerNameSnapshot(seller.name())
                .sellerAddressSnapshot(seller.address()).buyerNameSnapshot(document.buyer().name())
                .buyerAddressSnapshot(document.buyer().address()).buyerAddressType(document.buyerAddressType())
                .currencyCode(order.currency()).listSubtotal(order.subtotal()).comboDiscountTotal(order.comboDiscount())
                .otherDiscountTotal(order.otherDiscount()).shippingFee(order.shipping()).taxTotal(order.tax())
                .grandTotal(order.total()).paymentMethod(payment.method()).paidAmount(payment.paid())
                .paidAt(payment.paidAt()).build();
        var items = new ArrayList<InvoiceItemEntity>();
        for (var line : source.lines()) {
            var shown = document.items().get(items.size());
            items.add(InvoiceItemEntity.builder().invoice(invoice).sourceOrderItemId(line.id())
                    .linePosition(shown.position()).skuSnapshot(line.sku()).productNameSnapshot(line.name())
                    .comboNameSnapshot(shown.comboName()).quantity(line.quantity()).listUnitPrice(line.price())
                    .allocatedDiscountAmount(line.discount()).lineTotal(line.total()).build());
        }
        invoices.persist(invoice, items);
        return new Issuance(true, new Detail(invoice.getInvoiceId().toString(), invoice.getInvoiceNumber(),
                invoice.getIssuedAt(), document));
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ, timeout = 10)
    public Page listAdmin(Filters filters) {
        return list(filters, null);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ, timeout = 10)
    public Page listCustomer(Filters filters, String owner) {
        return list(filters, Objects.requireNonNull(owner));
    }

    private Page list(Filters filters, String owner) {
        var result = invoices.list(filters, owner);
        return new Page(filters.page(), filters.size(), Long.toString(result.total()),
                result.items().stream().map(InvoiceService::summary).toList());
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ, timeout = 10)
    public Detail detailAdmin(long id) {
        return detail(invoices.find(id, null).orElseThrow(InvoiceService::notFound));
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ, timeout = 10)
    public Detail detailCustomer(long id, String owner) {
        return detail(invoices.find(id, Objects.requireNonNull(owner)).orElseThrow(InvoiceService::notFound));
    }

    private static Summary summary(InvoiceEntity entity) {
        return new Summary(entity.getInvoiceId().toString(), entity.getInvoiceNumber(), entity.getOrderNumberSnapshot(),
                entity.getIssuedAt(), entity.getCurrencyCode(), money(entity.getGrandTotal()));
    }

    private Detail detail(InvoiceEntity entity) {
        var items = invoices.items(entity.getInvoiceId()).stream()
                .map(item -> new Line(item.getLinePosition(), item.getSkuSnapshot(), item.getProductNameSnapshot(),
                        item.getComboNameSnapshot(), item.getQuantity(), money(item.getListUnitPrice()),
                        money(item.getAllocatedDiscountAmount()), money(item.getLineTotal())))
                .toList();
        var totals = new Totals(entity.getCurrencyCode(), money(entity.getListSubtotal()),
                money(entity.getComboDiscountTotal()), money(entity.getOtherDiscountTotal()),
                money(entity.getShippingFee()), money(entity.getTaxTotal()), money(entity.getGrandTotal()));
        var document = new Document(entity.getOrderNumberSnapshot(),
                new Party(entity.getSellerNameSnapshot(), entity.getSellerAddressSnapshot()),
                new Party(entity.getBuyerNameSnapshot(), entity.getBuyerAddressSnapshot()), entity.getBuyerAddressType(),
                totals, new Payment(entity.getPaymentMethod(), money(entity.getPaidAmount()), entity.getPaidAt()), items);
        return new Detail(entity.getInvoiceId().toString(), entity.getInvoiceNumber(), entity.getIssuedAt(), document);
    }

    private String version(Source source) {
        byte[] encoded = mapper.writeValueAsBytes(List.of("invoice-preview-v1", source, seller));
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(encoded));
        } catch (NoSuchAlgorithmException unavailable) {
            throw new IllegalStateException("Missing mandatory SHA-256 support", unavailable);
        }
    }

    private static boolean sqlError(Throwable failure, int code) {
        for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
            if (cause instanceof SQLException sql && sql.getErrorCode() == code) return true;
        }
        return false;
    }

    private static ApplicationException notFound() {
        return new ApplicationException(ErrorCode.RESOURCE_NOT_FOUND);
    }

    public record Issuance(boolean created, Detail detail) {}
}
