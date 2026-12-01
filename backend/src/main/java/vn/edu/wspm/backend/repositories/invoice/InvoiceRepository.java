package vn.edu.wspm.backend.repositories.invoice;

import jakarta.persistence.EntityManager;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Optional;
import org.springframework.stereotype.Repository;
import vn.edu.wspm.backend.entities.InvoiceEntity;
import vn.edu.wspm.backend.entities.InvoiceItemEntity;

@Repository
public class InvoiceRepository {
    private static final String OWNED = """
            EXISTS (SELECT c.customerId FROM CustomerEntity c
                WHERE c.customerId = i.customerId AND c.userId = :owner)
            """;

    private final EntityManager entityManager;

    public InvoiceRepository(EntityManager entityManager) {
        this.entityManager = entityManager;
    }

    public Optional<InvoiceEntity> findByOrder(String orderId) {
        return entityManager.createQuery("SELECT i FROM InvoiceEntity i WHERE i.orderId = :id", InvoiceEntity.class)
                .setParameter("id", orderId).getResultList().stream().findFirst();
    }

    public Optional<InvoiceEntity> find(long id, String owner) {
        String jpql = "SELECT i FROM InvoiceEntity i WHERE i.invoiceId = :id";
        if (owner != null) {
            jpql += " AND " + OWNED;
        }
        var query = entityManager.createQuery(jpql, InvoiceEntity.class).setParameter("id", id);
        if (owner != null) {
            query.setParameter("owner", owner);
        }
        return query.getResultList().stream().findFirst();
    }

    public List<InvoiceItemEntity> items(long id) {
        return entityManager.createQuery("""
                SELECT item FROM InvoiceItemEntity item
                WHERE item.invoice.invoiceId = :id ORDER BY item.linePosition
                """, InvoiceItemEntity.class).setParameter("id", id).getResultList();
    }

    public Result list(Filters filters, String owner) {
        var predicates = new ArrayList<String>();
        var parameters = new LinkedHashMap<String, Object>();
        if (owner != null) {
            predicates.add(OWNED);
            parameters.put("owner", owner);
        }
        if (filters.invoiceId() != null) {
            predicates.add("i.invoiceId = :invoiceId");
            parameters.put("invoiceId", filters.invoiceId());
        }
        if (filters.orderNumber() != null) {
            predicates.add("i.orderNumberSnapshot = :orderNumber");
            parameters.put("orderNumber", filters.orderNumber());
        }
        if (filters.from() != null) {
            predicates.add("i.issuedAt >= :from");
            parameters.put("from", filters.from());
        }
        if (filters.to() != null) {
            predicates.add("i.issuedAt < :to");
            parameters.put("to", filters.to());
        }

        String from = " FROM InvoiceEntity i";
        if (!predicates.isEmpty()) {
            from += " WHERE " + String.join(" AND ", predicates);
        }
        var count = entityManager.createQuery("SELECT COUNT(i)" + from, Long.class);
        var items = entityManager.createQuery("SELECT i" + from
                + " ORDER BY i.issuedAt DESC, i.invoiceId DESC", InvoiceEntity.class);
        parameters.forEach(count::setParameter);
        parameters.forEach(items::setParameter);
        return new Result(count.getSingleResult(),
                items.setFirstResult(filters.page() * filters.size()).setMaxResults(filters.size()).getResultList());
    }

    public void persist(InvoiceEntity invoice, List<InvoiceItemEntity> items) {
        entityManager.persist(invoice);
        items.forEach(entityManager::persist);
        entityManager.flush();
    }

    public record Filters(int page, int size, Long invoiceId, String orderNumber, Instant from, Instant to) {}

    public record Result(long total, List<InvoiceEntity> items) {}
}
