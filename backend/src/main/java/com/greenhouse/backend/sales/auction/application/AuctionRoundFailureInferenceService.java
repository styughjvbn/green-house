package com.greenhouse.backend.sales.auction.application;

import com.greenhouse.backend.common.config.TimeConfig;
import com.greenhouse.backend.sales.api.partner.BusinessPartnerQueryApi;
import com.greenhouse.backend.sales.api.partner.PartnerType;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher;
import com.greenhouse.backend.sales.auction.repository.AtAuctionObservationRepository;
import com.greenhouse.backend.sales.auction.repository.AtAuctionObservationRepository.AuctionDay;
import com.greenhouse.backend.sales.auction.repository.AuctionAttemptRepository;
import com.greenhouse.backend.sales.auction.repository.AuctionShipmentLotRepository;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Infers failures for auction days that aT confirmed as held but whose results are still unknown.
 * The inference is provisional: later results shrink it and an operator may confirm it.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AuctionRoundFailureInferenceService {

  /** Held days are revisited for a week so late shipments and late aT confirmations catch up. */
  static final int LOOKBACK_DAYS = 7;

  private static final int LOT_LIMIT = 2_000;
  private final BusinessPartnerQueryApi partners;
  private final AtAuctionObservationRepository auctionDays;
  private final AuctionShipmentLotRepository lots;
  private final AuctionAttemptRepository attempts;
  private final Clock clock;

  /** One held auction day and the earliest shipment date that can still reach it. */
  public record Round(long partnerId, LocalDate auctionDate, LocalDate shipmentsFrom) {}

  @Transactional(readOnly = true)
  public List<Round> pendingRounds(int maxRounds) {
    if (maxRounds < 1) throw new IllegalArgumentException("maxRounds must be positive");
    var through = TimeConfig.farmToday(clock).minusDays(1);
    var from = through.minusDays(LOOKBACK_DAYS - 1);
    var byPartner =
        auctionDays
            .confirmedDays(from.minusDays(AuctionLotMatcher.MAX_SHIPMENT_AGE_DAYS), through)
            .stream()
            .collect(
                Collectors.groupingBy(
                    AuctionDay::partnerId,
                    Collectors.mapping(
                        AuctionDay::auctionDate, Collectors.toCollection(TreeSet::new))));
    if (byPartner.isEmpty()) return List.of();
    var houses = partners.getIdentities(byPartner.keySet());
    var rounds = new ArrayList<Round>();
    byPartner.entrySet().stream()
        .filter(
            entry -> {
              var partner = houses.get(entry.getKey());
              return partner != null && partner.partnerType() == PartnerType.AUCTION_HOUSE;
            })
        .sorted(Map.Entry.comparingByKey())
        .forEach(
            entry -> {
              for (var date : entry.getValue().subSet(from, true, through, true)) {
                rounds.add(
                    new Round(
                        entry.getKey(), date, shipmentsFrom(entry.getValue(), date, maxRounds)));
              }
            });
    return List.copyOf(rounds);
  }

  /** Records inferences for one round and returns the number of lots that received one. */
  @Transactional
  public int infer(Round round) {
    var ids =
        lots.findRoundLotIds(
            round.partnerId(),
            round.shipmentsFrom(),
            round.auctionDate(),
            PageRequest.ofSize(LOT_LIMIT + 1));
    if (ids.isEmpty()) return 0;
    if (ids.size() > LOT_LIMIT) {
      log.warn(
          "유찰 추정 대상 출하 품목이 상한을 넘어 보류합니다 partnerId={} date={}",
          round.partnerId(),
          round.auctionDate());
      return 0;
    }
    // Lock before loading so each lot is read after concurrent result writers commit.
    lots.lockRoundLots(ids);
    var candidates = lots.findRoundLotsWithAttempts(ids);
    // Initialize both collection levels in batches, without joining two collections at once.
    attempts.findAllWithResultLinesByLotIdIn(ids);
    int inferred = 0;
    for (var lot : candidates) {
      int quantity = lot.unknownRoundQuantity(round.auctionDate());
      if (quantity > 0) {
        lot.inferRoundFailure(round.auctionDate(), quantity);
        inferred++;
      }
    }
    return inferred;
  }

  private static LocalDate shipmentsFrom(TreeSet<LocalDate> heldDays, LocalDate date, int max) {
    var from = date.minusDays(AuctionLotMatcher.MAX_SHIPMENT_AGE_DAYS);
    var rounds = new TreeSet<>(heldDays.subSet(from, true, date, true));
    // A lot shipped on a dropped round's day first reaches the next held round.
    while (rounds.size() > max) from = rounds.pollFirst();
    return from;
  }
}
