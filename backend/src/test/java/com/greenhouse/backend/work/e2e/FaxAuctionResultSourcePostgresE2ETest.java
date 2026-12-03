package com.greenhouse.backend.work.e2e;

import static org.assertj.core.api.Assertions.assertThat;

import com.greenhouse.backend.sales.auction.integration.PostgresFaxAuctionResultSource;
import java.sql.DriverManager;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.testcontainers.postgresql.PostgreSQLContainer;

@Tag("work-e2e")
class FaxAuctionResultSourcePostgresE2ETest {

  @Test
  void readsFaxResultsWithoutLotsAndPreservesNullAmountsAndSourceOrder() throws Exception {
    try (var postgres = new PostgreSQLContainer("postgres:18-alpine")) {
      postgres.start();
      try (var connection =
              DriverManager.getConnection(
                  postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
          var sql = connection.createStatement()) {
        sql.execute(
            """
            CREATE SCHEMA fax_ingest;
            CREATE ROLE fax_result_test_reader LOGIN PASSWORD 'reader-test-password';
            CREATE TABLE fax_ingest.fax_ocr_latest (
              document_id text, original_path text, version integer, finished_at timestamptz, result jsonb
            );
            GRANT USAGE ON SCHEMA fax_ingest TO fax_result_test_reader;
            GRANT SELECT ON fax_ingest.fax_ocr_latest TO fax_result_test_reader;
            INSERT INTO fax_ingest.fax_ocr_latest VALUES
            ('fax-first', 'fax-first/fax.tif', 1, '2026-06-21T01:00:00Z',
              '{"schemaVersion":2,"auctionDate":"2026-06-21","market":"음성화훼유통센터","rows":[
                {"page":1,"row":1,"auctionNumber":"233-10","itemName":"미니퍼플","grade":"상",
                 "quantity":15,"unitPrice":0,"saleAmount":0,"memo":null,"effectiveMemo":"3송이~",
                 "reviewFields":[],"checks":[]},
                {"page":1,"row":2,"auctionNumber":"233-12","itemName":"미니퍼플",
                 "quantity":15,"unitPrice":null,"saleAmount":null,"reviewFields":["saleAmount"],"checks":[]}
              ]}'),
            ('fax-second', 'fax-second/fax.tif', 2, '2026-06-21T02:00:00Z',
              '{"schemaVersion":2,"auctionDate":"2026-06-21","market":"음성","rows":[
                {"page":2,"row":1,"auctionNumber":"233-12","itemName":"미니퍼플",
                 "quantity":15,"unitPrice":null,"saleAmount":null,"reviewFields":["saleAmount"],"checks":[]}
              ]}'),
            ('fax-header-unreadable', 'fax-header-unreadable/fax.tif', 1, '2026-06-21T02:00:00Z',
              '{"schemaVersion":2,"auctionDate":null,"market":null,"rows":[
                {"page":1,"row":1,"auctionNumber":null,"itemName":"미니퍼플",
                 "quantity":15,"unitPrice":0,"saleAmount":0,"reviewFields":["auctionNumber"],"checks":[]}
              ]}'),
            ('fax-v3', 'fax-v3/fax.tif', 3, '2026-06-21T03:00:00Z',
              '{"schemaVersion":3,"pages":[{"page":1,"tables":[{"table":1,"rows":[]}]}]}'),
            ('other-format', 'other-format/fax.tif', 1, '2026-06-21T03:00:00Z',
              '{"schemaVersion":4,"pages":[]}');
            """);
      }

      var source =
          new PostgresFaxAuctionResultSource(
              postgres.getJdbcUrl(), "fax_result_test_reader", "reader-test-password", false);
      assertThat(source.configured()).isTrue();
      var docs = source.documentsAfter("", 20);
      assertThat(docs).hasSize(4);
      assertThat(docs.getLast().id()).isEqualTo("fax-v3");
      assertThat(docs.getLast().payload().path("schemaVersion").asInt()).isEqualTo(3);
      assertThat(source.documentsAfter("fax-header-unreadable", 1)).containsExactly(docs.get(2));
      var first = docs.get(0);
      assertThat(first.id()).isEqualTo("fax-first");
      assertThat(first.payload().path("rows").get(0).path("saleAmount").longValue()).isZero();
      assertThat(first.payload().path("rows").get(1).path("saleAmount").isNull());
      assertThat(first.payload().path("rows").get(0).path("effectiveMemo").asText())
          .isEqualTo("3송이~");
      var demo = new PostgresFaxAuctionResultSource(postgres.getJdbcUrl(), null, null, true);
      assertThat(demo.configured()).isFalse();
      assertThat(demo.documentsAfter("", 20)).isEmpty();
    }
  }
}
