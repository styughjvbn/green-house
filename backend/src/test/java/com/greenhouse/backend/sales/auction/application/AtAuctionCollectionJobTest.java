package com.greenhouse.backend.sales.auction.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import com.greenhouse.backend.sales.api.partner.BusinessPartnerInfo;
import com.greenhouse.backend.sales.api.partner.BusinessPartnerQueryApi;
import com.greenhouse.backend.sales.api.partner.PartnerType;
import com.greenhouse.backend.sales.auction.application.port.out.AtOrchidAuctionSource;
import com.greenhouse.backend.sales.auction.application.port.out.AtOrchidAuctionSource.Market;
import com.greenhouse.backend.sales.auction.application.port.out.AtOrchidAuctionSource.Unavailable;
import com.greenhouse.backend.sales.auction.domain.AtAuctionObservation;
import com.greenhouse.backend.sales.auction.domain.AtAuctionObservation.Source;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class AtAuctionCollectionJobTest {

  private final Instant now = Instant.parse("2026-12-02T22:00:00Z");
  private final Clock clock = Clock.fixed(now, ZoneOffset.UTC);
  private final AtOrchidAuctionSource source = mock(AtOrchidAuctionSource.class);
  private final BusinessPartnerQueryApi partners = mock(BusinessPartnerQueryApi.class);
  private final AtAuctionObservationService writer = mock(AtAuctionObservationService.class);

  @Test
  void collectsSevenKoreanDatesAndUsesRealtimeForTodayWhenStatisticsFail() {
    var today = LocalDate.of(2026, 12, 3);
    var start = today.minusDays(6);
    when(partners.getInfo(1L)).thenReturn(partner(1L, true));
    when(partners.getInfo(2L)).thenReturn(partner(2L, true));
    when(partners.getInfo(3L)).thenReturn(partner(3L, false));
    when(source.dailyQuantities(Market.GOYANG, start, today))
        .thenReturn(Map.of(today.minusDays(1), 100L));
    when(source.dailyQuantities(Market.BUSAN, start, today)).thenThrow(new Unavailable("timeout"));
    when(source.hasRealtimeSale(Market.BUSAN, today)).thenReturn(true);

    new AtAuctionCollectionJob(
            source,
            partners,
            writer,
            clock,
            Map.of(Market.GOYANG, 1L, Market.BUSAN, 2L, Market.YANGJAE, 3L))
        .collect();

    verify(writer)
        .store(
            1L,
            Source.STATISTICS,
            now,
            start
                .datesUntil(today.plusDays(1))
                .map(
                    date ->
                        date.equals(today.minusDays(1))
                            ? new AtAuctionObservation(date, true, 100L)
                            : new AtAuctionObservation(date, false, null))
                .toList());
    verify(writer)
        .store(2L, Source.REALTIME, now, List.of(new AtAuctionObservation(today, true, null)));
    verifyNoMoreInteractions(writer);
    verify(source).dailyQuantities(Market.GOYANG, start, today);
    verify(source).dailyQuantities(Market.BUSAN, start, today);
    verify(source).hasRealtimeSale(Market.BUSAN, today);
    verifyNoMoreInteractions(source);
  }

  @Test
  void registersTheJobOnlyInAnEnabledNonDemoEnvironment() {
    var runner =
        new ApplicationContextRunner()
            .withUserConfiguration(AtAuctionCollectionConfiguration.class)
            .withBean(AtOrchidAuctionSource.class, () -> source)
            .withBean(BusinessPartnerQueryApi.class, () -> partners)
            .withBean(AtAuctionObservationService.class, () -> writer)
            .withBean(Clock.class, () -> clock)
            .withPropertyValues("sales.auction.at.partner-ids.goyang=1");
    runner.run(context -> assertThat(context).doesNotHaveBean(AtAuctionCollectionJob.class));
    runner
        .withPropertyValues("sales.auction.at.enabled=true", "app.demo.enabled=true")
        .run(context -> assertThat(context).doesNotHaveBean(AtAuctionCollectionJob.class));
    runner
        .withPropertyValues("sales.auction.at.enabled=true")
        .run(context -> assertThat(context).hasSingleBean(AtAuctionCollectionJob.class));
  }

  private static BusinessPartnerInfo partner(long id, boolean active) {
    return new BusinessPartnerInfo(
        id, "경매장", PartnerType.AUCTION_HOUSE, active, null, null, null, null);
  }
}
