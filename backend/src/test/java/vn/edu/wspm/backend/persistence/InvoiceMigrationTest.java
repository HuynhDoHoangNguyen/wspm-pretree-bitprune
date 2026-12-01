package vn.edu.wspm.backend.persistence;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import vn.edu.wspm.backend.testsupport.OwnedMySql;

class InvoiceMigrationTest {

    @Test
    void upgradesFromV5WithoutRewritingSourceRowsOrCreatingInvoices() {
        try (var database = new OwnedMySql()) {
            DataSource dataSource = database.dataSource();
            var jdbc = new JdbcTemplate(dataSource);
            var v5 = Flyway.configure().dataSource(dataSource).locations("classpath:db/migration")
                    .target("5").load();
            assertEquals(5, v5.migrate().migrationsExecuted);
            v5.validate();
            var fixture = new ResourceDatabasePopulator(new ClassPathResource("invoice/source-orders.sql"));
            fixture.setSqlScriptEncoding("UTF-8");
            fixture.execute(dataSource);

            var before = sourceRows(jdbc);
            var checksums = checksums(jdbc);

            var latest = Flyway.configure().dataSource(dataSource).locations("classpath:db/migration").load();
            assertEquals(1, latest.migrate().migrationsExecuted);
            latest.validate();
            assertEquals("6", latest.info().current().getVersion().getVersion());
            assertEquals(0, latest.migrate().migrationsExecuted);
            assertEquals(checksums, checksums(jdbc));
            assertEquals(before, sourceRows(jdbc));
            assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM INVOICE", Integer.class));
            assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM INVOICE_ITEM", Integer.class));
        }
    }

    private static Map<String, List<Map<String, Object>>> sourceRows(JdbcTemplate jdbc) {
        var rows = new LinkedHashMap<String, List<Map<String, Object>>>();
        for (String table : List.of("USER_ACCOUNT", "ROLE", "USER_ROLE", "CUSTOMER", "CATEGORY", "PRODUCT",
                "ORDERS", "ORDER_ITEM", "ORDER_ADDRESS", "ORDER_APPLIED_COMBO", "PAYMENT",
                "DATASET_SNAPSHOT", "MINING_RUN", "COMBO_BATCH", "COMBO")) {
            rows.put(table, jdbc.queryForList("SELECT * FROM " + table + " ORDER BY 1, 2"));
        }
        return rows;
    }

    private static List<Map<String, Object>> checksums(JdbcTemplate jdbc) {
        return jdbc.queryForList(
                "SELECT version, checksum FROM flyway_schema_history WHERE installed_rank <= 5 ORDER BY installed_rank");
    }
}
