package com.greenhouse.backend.sales.auction.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.greenhouse.backend.sales.api.partner.BusinessPartnerQueryApi;
import com.greenhouse.backend.sales.api.partner.BusinessPartnerQueryApi.Identity;
import com.greenhouse.backend.sales.api.partner.PartnerType;
import com.greenhouse.backend.sales.auction.application.AuctionRoundFailureInferenceService.Round;
import com.greenhouse.backend.sales.auction.repository.AtAuctionObservationRepository;
import com.greenhouse.backend.sales.auction.repository.AtAuctionObservationRepository.AuctionDay;
import com.greenhouse.backend.sales.auction.repository.AuctionAttemptRepository;
import com.greenhouse.backend.sales.auction.repository.AuctionShipmentLotRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class AuctionRoundFailureInferenceJobTest {

  private static final LocalDate TODAY = LocalDate.of(2026, 9, 20);
  private final Clock clock = Clock.fixed(Instant.parse("2026-09-20T03:00:00Z"), ZoneOffset.UTC);
  private final BusinessPartnerQueryApi partners = mock(BusinessPartnerQueryApi.class);
  private final AtAuctionObservationRepository auctionDays =
      mock(AtAuctionObservationRepository.class);

  @Test
  void plansHeldDaysUntilYesterdayWithACommonRoundLimit() {
    var held =
        Stream.of("08-25", "09-01", "09-05", "09-10", "09-13", "09-16", "09-19")
            .map(day -> new AuctionDay(1L, LocalDate.parse("2026-" + day)))
            .toList();
    var through = TODAY.minusDays(1);
    var from = through.minusDays(AuctionRoundFailureInferenceService.LOOKBACK_DAYS - 1);
    when(auctionDays.confirmedDays(from.minusDays(30), through))
        .thenReturn(
            Stream.concat(
                    held.stream(),
                    Stream.of(new AuctionDay(2L, through), new AuctionDay(3L, through)))
                .toList());
    when(partners.getIdentities(any()))
        .thenReturn(
            Map.of(
                1L, new Identity(1L, "음성", PartnerType.AUCTION_HOUSE),
                2L, new Identity(2L, "도매상", PartnerType.WHOLESALE)));

    var service =
        new AuctionRoundFailureInferenceService(
            partners,
            auctionDays,
            mock(AuctionShipmentLotRepository.class),
            mock(AuctionAttemptRepository.class),
            clock);

    assertThat(service.pendingRounds(3))
        .containsExactly(
            new Round(1L, LocalDate.of(2026, 9, 13), LocalDate.of(2026, 9, 1)),
            new Round(1L, LocalDate.of(2026, 9, 16), LocalDate.of(2026, 9, 5)),
            new Round(1L, LocalDate.of(2026, 9, 19), LocalDate.of(2026, 9, 10)));
  }

  @Test
  void continuesWithLaterRoundsWhenOneRoundFails() {
    var service = mock(AuctionRoundFailureInferenceService.class);
    var failing = new Round(1L, TODAY.minusDays(4), TODAY.minusDays(10));
    var next = new Round(1L, TODAY.minusDays(1), TODAY.minusDays(7));
    when(service.pendingRounds(6)).thenReturn(List.of(failing, next));
    when(service.infer(failing)).thenThrow(new IllegalStateException("lock timeout"));

    new AuctionRoundFailureInferenceJob(service, 6).infer();

    verify(service).infer(next);
  }

  @Test
  void registersTheJobOnlyInAnEnabledNonDemoEnvironment() {
    var runner =
        new ApplicationContextRunner()
            .withUserConfiguration(AuctionRoundFailureInferenceConfiguration.class)
            .withBean(
                AuctionRoundFailureInferenceService.class,
                () -> mock(AuctionRoundFailureInferenceService.class));
    runner.run(
        context -> assertThat(context).doesNotHaveBean(AuctionRoundFailureInferenceJob.class));
    runner
        .withPropertyValues("sales.auction.round-failure.enabled=true", "app.demo.enabled=true")
        .run(
            context -> assertThat(context).doesNotHaveBean(AuctionRoundFailureInferenceJob.class));
    runner
        .withPropertyValues("sales.auction.round-failure.enabled=true")
        .run(context -> assertThat(context).hasSingleBean(AuctionRoundFailureInferenceJob.class));
    runner
        .withPropertyValues(
            "sales.auction.round-failure.enabled=true", "sales.auction.round-failure.max-rounds=0")
        .run(context -> assertThat(context).hasFailed());
  }
}
