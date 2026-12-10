package com.greenhouse.backend.sales.auction.application;

import com.greenhouse.backend.common.config.TimeConfig;
import com.greenhouse.backend.common.exception.NotFoundException;
import com.greenhouse.backend.sales.api.partner.BusinessPartnerQueryApi;
import com.greenhouse.backend.sales.api.partner.PartnerType;
import com.greenhouse.backend.sales.auction.application.port.out.AtOrchidAuctionSource;
import com.greenhouse.backend.sales.auction.application.port.out.AtOrchidAuctionSource.Market;
import com.greenhouse.backend.sales.auction.application.port.out.AtOrchidAuctionSource.Unavailable;
import com.greenhouse.backend.sales.auction.domain.AtAuctionObservation;
import com.greenhouse.backend.sales.auction.domain.AtAuctionObservation.Source;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;

@Slf4j
@RequiredArgsConstructor
class AtAuctionCollectionJob {

  private static final int LOOKBACK_DAYS = 7;
  private final AtOrchidAuctionSource source;
  private final BusinessPartnerQueryApi partners;
  private final AtAuctionObservationService observations;
  private final Clock clock;
  private final Map<Market, Long> partnerIds;

  @Scheduled(
      cron = "${sales.auction.at.cron:0 30 6,14 * * *}",
      zone = "Asia/Seoul",
      scheduler = "atAuctionScheduler")
  public void collect() {
    var today = TimeConfig.farmToday(clock);
    var from = today.minusDays(LOOKBACK_DAYS - 1);
    for (var market : Market.values()) {
      if (Thread.currentThread().isInterrupted()) return;
      Long partnerId = partnerIds.get(market);
      if (partnerId == null || !isActiveAuctionHouse(partnerId)) continue;
      boolean confirmedToday = collectStatistics(market, partnerId, from, today);
      if (!confirmedToday && market != Market.GOYANG && !Thread.currentThread().isInterrupted()) {
        collectRealtime(market, partnerId, today);
      }
    }
  }

  private boolean collectStatistics(
      Market market, long partnerId, LocalDate from, LocalDate today) {
    var checkedAt = clock.instant();
    try {
      var quantities = source.dailyQuantities(market, from, today);
      var days =
          from.datesUntil(today.plusDays(1))
              .map(
                  date ->
                      new AtAuctionObservation(
                          date, quantities.containsKey(date), quantities.get(date)))
              .toList();
      observations.store(partnerId, Source.STATISTICS, checkedAt, days);
      return quantities.containsKey(today);
    } catch (Unavailable exception) {
      log.warn(
          "aT 경매통계 조회 실패 market={} dates={}..{}: {}", market, from, today, exception.getMessage());
      return false;
    }
  }

  private void collectRealtime(Market market, long partnerId, LocalDate today) {
    var checkedAt = clock.instant();
    try {
      boolean confirmed = source.hasRealtimeSale(market, today);
      observations.store(
          partnerId,
          Source.REALTIME,
          checkedAt,
          List.of(new AtAuctionObservation(today, confirmed, null)));
    } catch (Unavailable exception) {
      log.warn("aT 실시간 경매 조회 실패 market={} date={}: {}", market, today, exception.getMessage());
    }
  }

  private boolean isActiveAuctionHouse(long partnerId) {
    try {
      var partner = partners.getInfo(partnerId);
      if (partner.active() && partner.partnerType() == PartnerType.AUCTION_HOUSE) return true;
    } catch (NotFoundException ignored) {
      // A missing, inactive, or wrongly typed partner is a configuration error.
    }
    log.warn("aT 경매 수집 대상에 활성 경매장 거래처가 필요합니다 partnerId={}", partnerId);
    return false;
  }
}
