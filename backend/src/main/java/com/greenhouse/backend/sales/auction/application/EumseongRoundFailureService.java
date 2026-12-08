package com.greenhouse.backend.sales.auction.application;

import com.greenhouse.backend.common.config.TimeConfig;
import com.greenhouse.backend.common.exception.ConflictException;
import com.greenhouse.backend.sales.api.partner.BusinessPartnerQueryApi;
import com.greenhouse.backend.sales.api.partner.PartnerTextMatch;
import com.greenhouse.backend.sales.api.partner.PartnerType;
import com.greenhouse.backend.sales.auction.domain.AuctionShipmentLot;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher;
import com.greenhouse.backend.sales.auction.repository.AtAuctionObservationRepository;
import com.greenhouse.backend.sales.auction.repository.AuctionAttemptRepository;
import com.greenhouse.backend.sales.auction.repository.AuctionShipmentLotRepository;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.TreeSet;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class EumseongRoundFailureService {

  private static final String MARKET = "음성";
  private static final int LOT_LIMIT = 2_000;
  private final BusinessPartnerQueryApi partners;
  private final AtAuctionObservationRepository auctionDays;
  private final CollectedAuctionResultRepository collected;
  private final AuctionShipmentLotRepository lots;
  private final AuctionAttemptRepository attempts;
  private final AuctionMatchingRulesService rules;
  private final Clock clock;

  public enum RoundFailureReadiness {
    READY,
    ROUND_UNCONFIRMED,
    RESULTS_PENDING,
    SEARCH_LIMIT_REACHED
  }

  public record RoundFailureCandidate(
      long lotId, LocalDate shipmentDate, String varietyName, int quantity) {}

  public record EumseongRoundFailurePreview(
      RoundFailureReadiness readiness,
      long pendingCount,
      List<RoundFailureCandidate> candidates,
      String revision) {}

  public record EumseongRoundFailureRegistration(int registeredCount) {}

  private record Scope(long partnerId, LocalDate from, LocalDate date) {}

  private record PlannedFailure(AuctionShipmentLot lot, RoundFailureCandidate candidate) {}

  private record Plan(EumseongRoundFailurePreview preview, List<PlannedFailure> failures) {}

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public EumseongRoundFailurePreview preview(LocalDate date) {
    return plan(scope(date), false).preview();
  }

  @Transactional
  public EumseongRoundFailureRegistration register(LocalDate date, String revision) {
    var plan = plan(scope(date), true);
    if (plan.preview().readiness() != RoundFailureReadiness.READY
        || !plan.preview().revision().equals(revision)) {
      throw new ConflictException(
          "AUCTION_ROUND_FAILURES_CHANGED", "회차 또는 유찰 등록 대상이 바뀌었습니다. 다시 조회해 주세요.");
    }
    var at = TimeConfig.utcNow(clock);
    for (var failure : plan.failures()) {
      failure.lot().recordInferredRoundFailure(date, failure.candidate().quantity(), at);
    }
    return new EumseongRoundFailureRegistration(plan.failures().size());
  }

  private Scope scope(LocalDate date) {
    if (date.isAfter(TimeConfig.farmToday(clock))) return null;
    var ids = partners.findMatchingIds(PartnerTextMatch.NAME_EXACT, MARKET);
    var houses =
        partners.getIdentities(ids).values().stream()
            .filter(partner -> partner.partnerType() == PartnerType.AUCTION_HOUSE)
            .toList();
    if (houses.size() != 1) return null;
    long partnerId = houses.getFirst().id();
    if (!auctionDays.hasConfirmedStatistics(partnerId, date)) return null;
    var from = date.minusDays(AuctionLotMatcher.MAX_SHIPMENT_AGE_DAYS);
    var dates = new TreeSet<>(auctionDays.confirmedDates(partnerId, from, date));
    for (var reported : collected.matchingDates(MARKET)) {
      if (reported.isAfter(from) && reported.isBefore(date)) dates.add(reported);
    }
    int maxRounds = rules.current().forMarket(MARKET).maxRounds();
    while (dates.size() > maxRounds) {
      from = dates.pollFirst();
    }
    return new Scope(partnerId, from, date);
  }

  private Plan plan(Scope scope, boolean lock) {
    if (scope == null) return unavailable(RoundFailureReadiness.ROUND_UNCONFIRMED, 0);
    if (lock) collected.lockRoundResults(MARKET, scope.from(), scope.date());
    long pending = collected.countUnsettledResults(MARKET, scope.from(), scope.date());
    if (pending > 0) return unavailable(RoundFailureReadiness.RESULTS_PENDING, pending);

    var ids =
        lots.findRoundLotIds(
            scope.partnerId(), scope.from(), scope.date(), PageRequest.ofSize(LOT_LIMIT + 1));
    if (ids.size() > LOT_LIMIT) return unavailable(RoundFailureReadiness.SEARCH_LIMIT_REACHED, 0);
    var failures = new ArrayList<PlannedFailure>();
    if (!ids.isEmpty()) {
      if (lock) lots.lockRoundLots(ids);
      var candidates = lots.findRoundLotsWithAttempts(ids);
      // Initialize both collection levels in batches, without joining two collections at once.
      attempts.findAllWithResultLinesByLotIdIn(ids);
      for (var lot : candidates) {
        int quantity = lot.unrecordedRoundFailureQuantity(scope.date());
        if (quantity > 0) {
          failures.add(
              new PlannedFailure(
                  lot,
                  new RoundFailureCandidate(
                      lot.getId(),
                      lot.getShipment().getShipmentDate(),
                      lot.getVarietyName(),
                      quantity)));
        }
      }
    }
    var candidates = failures.stream().map(PlannedFailure::candidate).toList();
    String selection =
        candidates.stream()
            .map(candidate -> candidate.lotId() + ":" + candidate.quantity())
            .collect(Collectors.joining(",", scope.partnerId() + ":" + scope.date() + ":", ""));
    String revision = UUID.nameUUIDFromBytes(selection.getBytes(StandardCharsets.UTF_8)).toString();
    return new Plan(
        new EumseongRoundFailurePreview(RoundFailureReadiness.READY, 0, candidates, revision),
        failures);
  }

  private static Plan unavailable(RoundFailureReadiness readiness, long pendingCount) {
    return new Plan(
        new EumseongRoundFailurePreview(readiness, pendingCount, List.of(), null), List.of());
  }
}
