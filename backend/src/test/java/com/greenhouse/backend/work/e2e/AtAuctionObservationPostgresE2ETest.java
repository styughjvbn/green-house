package com.greenhouse.backend.work.e2e;

import static org.assertj.core.api.Assertions.assertThat;

import com.greenhouse.backend.sales.api.partner.PartnerType;
import com.greenhouse.backend.sales.auction.application.AtAuctionObservationService;
import com.greenhouse.backend.sales.auction.domain.AtAuctionObservation;
import com.greenhouse.backend.sales.auction.domain.AtAuctionObservation.Source;
import com.greenhouse.backend.sales.partner.domain.BusinessPartner;
import com.greenhouse.backend.sales.partner.repository.BusinessPartnerRepository;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

@Tag("work-e2e")
class AtAuctionObservationPostgresE2ETest extends WorkE2ETestBase {

  @Autowired AtAuctionObservationService observations;
  @Autowired BusinessPartnerRepository partners;
  @Autowired JdbcTemplate jdbc;

  @Test
  void concurrentAndEmptyRefreshesPreserveTheLatestConfirmedQuantity() throws Exception {
    long partnerId =
        partners
            .saveAndFlush(
                new BusinessPartner("양재", PartnerType.AUCTION_HOUSE, null, null, null, null))
            .getId();
    var auctionDate = LocalDate.of(2026, 12, 3);
    var checkedAt = Instant.parse("2026-12-03T03:00:00Z");
    var start = new CountDownLatch(1);
    try (var executor = Executors.newFixedThreadPool(2)) {
      var first =
          executor.submit(
              () -> {
                start.await();
                observations.store(
                    partnerId,
                    Source.STATISTICS,
                    checkedAt,
                    List.of(new AtAuctionObservation(auctionDate, true, 30L)));
                return null;
              });
      var second =
          executor.submit(
              () -> {
                start.await();
                observations.store(
                    partnerId,
                    Source.STATISTICS,
                    checkedAt.plusSeconds(60),
                    List.of(new AtAuctionObservation(auctionDate, true, 45L)));
                return null;
              });
      start.countDown();
      first.get(10, TimeUnit.SECONDS);
      second.get(10, TimeUnit.SECONDS);
    }
    observations.store(
        partnerId,
        Source.STATISTICS,
        checkedAt.plusSeconds(120),
        List.of(new AtAuctionObservation(auctionDate, false, null)));
    observations.store(
        partnerId,
        Source.REALTIME,
        checkedAt,
        List.of(new AtAuctionObservation(auctionDate, true, null)));

    var stored =
        jdbc.query(
            """
            SELECT source, last_checked_at, last_confirmed_at, trade_quantity
              FROM auction_at_orchid_observations
             WHERE partner_id = ? AND auction_date = ?
             ORDER BY source
            """,
            (rs, index) ->
                new Observation(
                    rs.getString("source"),
                    rs.getObject("last_checked_at", OffsetDateTime.class).toInstant(),
                    rs.getObject("last_confirmed_at", OffsetDateTime.class).toInstant(),
                    rs.getObject("trade_quantity", Long.class)),
            partnerId,
            auctionDate);
    assertThat(stored)
        .containsExactly(
            new Observation("REALTIME", checkedAt, checkedAt, null),
            new Observation(
                "STATISTICS", checkedAt.plusSeconds(120), checkedAt.plusSeconds(60), 45L));
  }

  private record Observation(
      String source, Instant checkedAt, Instant confirmedAt, Long quantity) {}
}
