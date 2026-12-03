package com.greenhouse.backend.sales.auction.application;

import com.greenhouse.backend.common.config.TimeConfig;
import com.greenhouse.backend.common.exception.ConflictException;
import com.greenhouse.backend.common.exception.NotFoundException;
import com.greenhouse.backend.sales.api.partner.BusinessPartnerQueryApi;
import com.greenhouse.backend.sales.api.partner.PartnerTextMatch;
import com.greenhouse.backend.sales.api.partner.PartnerType;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionMatchingService.AppliedMemoSource;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionMatchingService.Recommendation;
import com.greenhouse.backend.sales.auction.domain.AuctionGrade;
import com.greenhouse.backend.sales.auction.domain.AuctionResultLine;
import com.greenhouse.backend.sales.auction.domain.AuctionShipmentLot;
import com.greenhouse.backend.sales.auction.domain.CollectedAuctionNormalization;
import com.greenhouse.backend.sales.auction.domain.CollectedAuctionNormalization.Comparison;
import com.greenhouse.backend.sales.auction.domain.CollectedAuctionRow;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher.Reason;
import com.greenhouse.backend.sales.auction.repository.AuctionAttemptRepository;
import com.greenhouse.backend.sales.auction.repository.AuctionResultLineRepository;
import com.greenhouse.backend.sales.auction.repository.AuctionShipmentLotRepository;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository.Current;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository.FaxContext;
import com.greenhouse.backend.sales.document.api.AuctionDocumentAmountApi;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class CollectedAuctionReviewService {

  private static final int CANDIDATE_LIMIT = 200;
  private static final List<String> V4_MARKETS = List.of("음성", "유통(양재)");
  private final CollectedAuctionResultRepository collected;
  private final AuctionShipmentLotRepository lots;
  private final AuctionResultLineRepository lines;
  private final BusinessPartnerQueryApi partners;
  private final AuctionDocumentAmountApi documents;
  private final AuctionAttemptRepository attempts;
  private final Clock clock;
  private final CollectedAuctionMatchingService matching;
  private final EntityManager entityManager;

  public record CollectedAuctionCandidate(
      long lotId,
      LocalDate shipmentDate,
      String varietyName,
      String grade,
      int availableQuantity,
      boolean gradeMatches,
      Integer auctionRound,
      Integer evidenceRank,
      String normalizedGrade) {}

  public record CollectedAuctionAllocation(@Positive long lotId, @Min(1) int quantity) {}

  public record ConfirmCollectedAuctionResult(
      @Positive long observationId,
      Long correctionId,
      @NotEmpty @Size(max = 50) List<@NotNull @Valid CollectedAuctionAllocation> allocations) {}

  public record CorrectCollectedAuctionResult(
      @Positive long observationId,
      @NotBlank @Size(max = 500) String reason,
      LocalDate shipmentDate,
      @NotBlank @Size(max = 150) String itemName,
      @Size(max = 100) String grade,
      @Size(max = 100) String quality,
      @Size(max = 1000) String memo,
      @Min(1) int quantity,
      @Min(0) Integer unitPrice,
      @Min(0) int saleAmount) {}

  public record CollectedAuctionResultDetail(
      long id,
      long observationId,
      Long correctionId,
      String correctionReason,
      CollectedAuctionRow source,
      CollectedAuctionRow values,
      Comparison comparison,
      String status,
      List<CollectedAuctionCandidate> candidates,
      List<CollectedAuctionAllocation> suggested,
      List<CollectedAuctionAllocation> allocations,
      boolean confirmable,
      boolean correctable,
      Reason matchingReason,
      Long historicalLotId,
      AppliedMemoSource appliedMemoSource) {}

  public CollectedAuctionResultDetail detail(long id) {
    return detail(collected.get(id));
  }

  private CollectedAuctionResultDetail detail(Current result) {
    var correction = collected.latestCorrection(result.observationId());
    var values = correction == null ? result.raw() : correction.values();
    var context = collected.faxContext(result.observationId());
    var comparison = comparison(result, values, context, correction == null);
    var allocations =
        collected.allocations(result.id()).stream()
            .map(
                allocation ->
                    new CollectedAuctionAllocation(allocation.lotId(), allocation.quantity()))
            .toList();
    var market = marketId(values.market());
    boolean correctable =
        market != null
            && result.confirmedObservationId() == null
            && values.hasBusinessIdentity()
            && !result.identityChanged();
    var candidateName = correction == null ? context.itemNameCandidate() : null;
    boolean v4 = correctable && V4_MARKETS.contains(values.market());
    var ranked =
        v4 ? matching.recommend(result, correction == null ? null : correction.id(), market) : null;
    List<CollectedAuctionCandidate> matches;
    List<CollectedAuctionAllocation> suggested = List.of();
    if (ranked != null && !ranked.incomplete()) {
      matches = candidates(ranked);
      suggested = suggested(ranked);
      comparison = comparison(values, ranked);
    } else if (correctable) {
      var found = findCandidates(values, market, comparison, candidateName, context.repeatedName());
      comparison = found.comparison();
      matches = found.lots();
    } else {
      matches = List.of();
    }
    boolean confirmable =
        correctable
            && values.hasUsableQuantityAndAmount()
            && !comparison.conflictingGrade()
            && (comparison.name() != null || !matches.isEmpty())
            && (ranked == null || ranked.reason() != Reason.REVIEW_REQUIRED)
            && (correction != null || result.status().equals("MATCH_PENDING"));
    if (!v4
        && confirmable
        && matches.size() == 1
        && matches.getFirst().availableQuantity() >= values.quantity()) {
      suggested =
          List.of(
              new CollectedAuctionAllocation(
                  matches.getFirst().lotId(), values.quantity().intValue()));
    }
    return new CollectedAuctionResultDetail(
        result.id(),
        result.observationId(),
        correction == null ? null : correction.id(),
        correction == null ? null : correction.reason(),
        result.raw(),
        values,
        comparison,
        result.status(),
        matches,
        confirmable ? suggested : List.of(),
        allocations,
        confirmable && !matches.isEmpty(),
        correctable,
        ranked == null ? null : ranked.reason(),
        ranked == null ? null : ranked.historicalLotId(),
        ranked == null ? null : ranked.memoSource());
  }

  @Transactional
  public CollectedAuctionResultDetail correct(
      long id, CorrectCollectedAuctionResult request, String actor) {
    var current = lock(id);
    if (!detail(current).correctable() || request.observationId() != current.observationId())
      throw stale();
    var row = current.raw();
    var corrected =
        new CollectedAuctionRow(
            row.auctionDate(),
            request.shipmentDate(),
            row.market(),
            row.marketOriginal(),
            row.auctionNumber(),
            request.itemName().trim(),
            clean(request.grade()),
            clean(request.quality()),
            clean(request.memo()),
            (long) request.quantity(),
            request.unitPrice() == null ? null : request.unitPrice().longValue(),
            (long) request.saleAmount(),
            List.of(),
            List.of());
    if (!corrected.hasUsableQuantityAndAmount()
        || (corrected.shipmentDate() != null
            && corrected.shipmentDate().isAfter(corrected.auctionDate())))
      throw new IllegalArgumentException("수량·단가·판매금액 또는 출하일을 확인해주세요.");
    collected.correct(current, TimeConfig.utcNow(clock), actor, request.reason().trim(), corrected);
    return detail(current);
  }

  @Transactional
  public CollectedAuctionResultDetail confirm(
      long id, ConfirmCollectedAuctionResult request, String actor) {
    var current = lock(id);
    var detail = detail(current);
    if (detail.observationId() != request.observationId()
        || !Objects.equals(detail.correctionId(), request.correctionId())) throw stale();
    var allocations =
        request.allocations().stream()
            .sorted(Comparator.comparingLong(CollectedAuctionAllocation::lotId))
            .toList();
    if (current.confirmedObservationId() != null) {
      if (current.confirmedObservationId().equals(request.observationId())
          && detail.allocations().equals(allocations)) return detail;
      throw stale();
    }
    if (!detail.confirmable()) throw stale();
    var values = detail.values();
    var candidateIds =
        detail.candidates().stream()
            .map(CollectedAuctionCandidate::lotId)
            .collect(Collectors.toSet());
    var lotIds = allocations.stream().map(CollectedAuctionAllocation::lotId).distinct().toList();
    if (lotIds.size() != allocations.size()
        || !candidateIds.containsAll(lotIds)
        || allocations.stream().mapToLong(CollectedAuctionAllocation::quantity).sum()
            != values.quantity()) throw new IllegalArgumentException("lot과 배분 수량 합계를 확인해주세요.");

    var chosen =
        detail.candidates().stream()
            .filter(candidate -> lotIds.contains(candidate.lotId()))
            .toList();
    saveConfirmation(
        current,
        marketId(values.market()),
        new ConfirmationSnapshot(
            values,
            detail.comparison(),
            detail.suggested().equals(allocations) ? detail.matchingReason() : null,
            detail.appliedMemoSource(),
            chosen,
            allocations,
            false),
        actor);
    return detail(collected.get(id));
  }

  record AutomaticMatchPlan(List<AutomaticMatch> matches, boolean searchLimitReached) {}

  record AutomaticMatch(
      Current source, Long correctionId, long marketId, ConfirmationSnapshot confirmation) {}

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  AutomaticMatchPlan planAutomaticMatches() {
    var matches = new ArrayList<AutomaticMatch>();
    boolean searchLimitReached = false;
    for (var venue : V4_MARKETS) {
      var market = marketId(venue);
      if (market == null) continue;
      var snapshot = matching.snapshot(venue, market);
      if (snapshot == null) {
        searchLimitReached = true;
        continue;
      }
      var recommendations = matching.recommendations(snapshot);
      for (var row : snapshot.rows()) {
        var ranked = recommendations.get(row.current().id());
        searchLimitReached |= ranked.reason() == Reason.SEARCH_LIMIT;
        if (ranked.suggested().isEmpty()) continue;
        var correction = row.correction();
        var values = correction == null ? row.current().raw() : correction.values();
        var comparison = comparison(values, ranked);
        if (comparison.conflictingGrade()) continue;
        var chosen =
            candidates(ranked).stream()
                .filter(candidate -> ranked.suggested().containsKey(candidate.lotId()))
                .toList();
        var allocations = suggested(ranked);
        matches.add(
            new AutomaticMatch(
                row.current(),
                correction == null ? null : correction.id(),
                market,
                new ConfirmationSnapshot(
                    values,
                    comparison,
                    ranked.reason(),
                    ranked.memoSource(),
                    chosen,
                    allocations,
                    true)));
      }
    }
    matches.sort(
        Comparator.comparing((AutomaticMatch match) -> match.source().raw().auctionDate())
            .thenComparing(match -> match.confirmation().values().saleAmount() == 0)
            .thenComparingLong(match -> match.source().id()));
    return new AutomaticMatchPlan(List.copyOf(matches), searchLimitReached);
  }

  @Transactional
  boolean confirmAutomaticMatch(AutomaticMatch match, String actor) {
    var current = lock(match.source().id());
    if (current.confirmedObservationId() != null
        || current.observationId() != match.source().observationId()
        || !current.status().equals(match.source().status())
        || current.identityChanged()) return false;
    var correction = collected.latestCorrection(current.observationId());
    if (!Objects.equals(correction == null ? null : correction.id(), match.correctionId()))
      return false;
    saveConfirmation(current, match.marketId(), match.confirmation(), actor);
    return true;
  }

  private void saveConfirmation(
      Current current, Long market, ConfirmationSnapshot confirmation, String actor) {
    var values = confirmation.values();
    var allocations = confirmation.allocations();
    var lotIds = allocations.stream().map(CollectedAuctionAllocation::lotId).toList();
    var targets = documents.lockForLots(lotIds);
    var saved = new LinkedHashMap<CollectedAuctionAllocation, AuctionResultLine>();
    var at = TimeConfig.utcNow(clock);
    for (var allocation : allocations) {
      var lot =
          lots.findForUpdateById(allocation.lotId())
              .orElseThrow(CollectedAuctionReviewService::stale);
      entityManager.refresh(lot, LockModeType.PESSIMISTIC_WRITE);
      if (!lot.getShipment().getAuctionHouseId().equals(market)) throw stale();
      saved.put(
          allocation,
          lot.recordCollectedResult(
              values.auctionDate(),
              allocation.quantity(),
              values.unitPrice() == null ? 0 : values.unitPrice().intValue(),
              values.grade(),
              confirmation.comparison().memo(),
              at));
    }
    lots.flush();
    saved.forEach(
        (allocation, line) ->
            collected.allocate(
                current.id(), allocation.lotId(), line.getId(), allocation.quantity()));
    for (var target : targets) {
      documents.updateGrossAmount(
          target.documentId(), lines.sumGrossAmountByLotIds(target.lotIds()));
    }
    collected.confirm(current, at, actor, confirmation);
  }

  record ConfirmationSnapshot(
      CollectedAuctionRow values,
      Comparison comparison,
      Reason recommendationReason,
      AppliedMemoSource appliedMemoSource,
      List<CollectedAuctionCandidate> candidates,
      List<CollectedAuctionAllocation> allocations,
      boolean automatic) {}

  private static List<CollectedAuctionCandidate> candidates(Recommendation ranked) {
    return ranked.options().stream()
        .map(
            option ->
                new CollectedAuctionCandidate(
                    option.lot().getId(),
                    option.lot().getShipment().getShipmentDate(),
                    option.lot().getVarietyName(),
                    option.lot().getShipmentGrade(),
                    option.capacity(),
                    option.evidence().gradeMatches(),
                    option.evidence().round(),
                    option.evidence().strength(),
                    CollectedAuctionNormalization.normalizedGrade(option.lot().getShipmentGrade())))
        .toList();
  }

  private static List<CollectedAuctionAllocation> suggested(Recommendation ranked) {
    return ranked.suggested().entrySet().stream()
        .sorted(Map.Entry.comparingByKey())
        .map(entry -> new CollectedAuctionAllocation(entry.getKey(), entry.getValue()))
        .toList();
  }

  private static Comparison comparison(CollectedAuctionRow values, Recommendation ranked) {
    return CollectedAuctionNormalization.compare(
        values,
        ranked.appliedMemo(),
        ranked.correctedName() == null ? values.itemName() : ranked.correctedName());
  }

  private Current lock(long id) {
    if (!collected.lock(id)) throw new NotFoundException("수집 경매 결과를 찾을 수 없습니다.");
    return collected.get(id);
  }

  private Long marketId(String market) {
    if (market == null) return null;
    var ids = partners.findMatchingIds(PartnerTextMatch.NAME_EXACT, market);
    var houses =
        partners.getIdentities(ids).values().stream()
            .filter(identity -> identity.partnerType() == PartnerType.AUCTION_HOUSE)
            .toList();
    return houses.size() == 1 ? houses.getFirst().id() : null;
  }

  private record CandidateSearch(Comparison comparison, List<CollectedAuctionCandidate> lots) {}

  private CandidateSearch findCandidates(
      CollectedAuctionRow values,
      long market,
      Comparison comparison,
      String candidateName,
      boolean repeatedName) {
    if (comparison.name() == null) return new CandidateSearch(comparison, List.of());
    var end = values.shipmentDate() == null ? values.auctionDate() : values.shipmentDate();
    var start = values.auctionDate().minusDays(AuctionLotMatcher.MAX_SHIPMENT_AGE_DAYS);
    if (end.isAfter(values.auctionDate()) || end.isBefore(start))
      return new CandidateSearch(comparison, List.of());
    if (values.shipmentDate() != null) start = end;
    var rows =
        lots.findCollectedCandidates(
            List.of(market), start, end, PageRequest.ofSize(CANDIDATE_LIMIT + 1));
    // An incomplete candidate set must not present a misleading unique suggestion.
    if (rows.size() > CANDIDATE_LIMIT) return new CandidateSearch(comparison, List.of());
    var originalName = comparison.name();
    var matchingLots =
        rows.stream().filter(lot -> matchesName(values.market(), originalName, lot)).toList();
    if (matchingLots.isEmpty() && candidateName != null) {
      var corrected =
          CollectedAuctionNormalization.compare(values, comparison.memo(), candidateName);
      var correctedLots =
          rows.stream().filter(lot -> matchesName(values.market(), corrected.name(), lot)).toList();
      if (!correctedLots.isEmpty() || repeatedName) {
        comparison = corrected;
        matchingLots = correctedLots;
      }
    }
    if (matchingLots.isEmpty()) return new CandidateSearch(comparison, List.of());
    var selected = comparison;
    var history =
        attempts
            .findAllWithResultLinesByLotIdIn(
                matchingLots.stream().map(AuctionShipmentLot::getId).toList())
            .stream()
            .collect(Collectors.groupingBy(attempt -> attempt.getShipmentLot().getId()));
    var candidates =
        matchingLots.stream()
            .map(
                lot -> {
                  var lotGrade = AuctionGrade.parse(lot.getShipmentGrade());
                  var comparisonGrade = AuctionGrade.parse(selected.normalizedGrade());
                  boolean gradeMatches =
                      comparisonGrade != null && comparisonGrade.matches(lotGrade);
                  return new CollectedAuctionCandidate(
                      lot.getId(),
                      lot.getShipment().getShipmentDate(),
                      lot.getVarietyName(),
                      lot.getShipmentGrade(),
                      lot.collectedResultCapacity(
                          values.auctionDate(), history.getOrDefault(lot.getId(), List.of())),
                      gradeMatches,
                      null,
                      null,
                      lotGrade == null ? null : lotGrade.normalized());
                })
            .filter(candidate -> candidate.availableQuantity() > 0)
            .sorted(
                Comparator.comparing(CollectedAuctionCandidate::gradeMatches)
                    .reversed()
                    .thenComparing(
                        CollectedAuctionCandidate::shipmentDate, Comparator.reverseOrder())
                    .thenComparing(CollectedAuctionCandidate::lotId))
            .toList();
    return new CandidateSearch(selected, candidates);
  }

  private boolean matchesName(String market, String name, AuctionShipmentLot lot) {
    String key = CollectedAuctionNormalization.nameKey(name);
    String variety = CollectedAuctionNormalization.nameKey(lot.getVarietyName());
    return !key.isEmpty()
        && (key.equals(variety)
            || key.equals(CollectedAuctionNormalization.nameKey(lot.getItemName()))
            || ("유통(양재)".equals(market) && "퍼플".equals(key) && "미니퍼플".equals(variety)));
  }

  private Comparison comparison(
      Current current, CollectedAuctionRow row, FaxContext context, boolean useOriginalContext) {
    String memo = row.memo();
    if (context.ordered()) {
      if (memo == null && useOriginalContext && "음성".equals(row.market()))
        memo = context.inheritedMemo();
      return CollectedAuctionNormalization.compare(row, memo);
    }
    if (memo == null
        && "음성".equals(row.market())
        && row.itemName() != null
        && !row.reviewFields().contains("memo")
        && !row.reviewFields().contains("itemName")) {
      String key = CollectedAuctionNormalization.nameKey(row.itemName());
      for (var preceding : collected.preceding(current)) {
        if (!key.equals(CollectedAuctionNormalization.nameKey(preceding.itemName()))
            || preceding.reviewFields().contains("itemName")
            || preceding.reviewFields().contains("memo")) break;
        if (preceding.memo() != null) {
          memo = preceding.memo();
          break;
        }
      }
    }
    return CollectedAuctionNormalization.compare(row, memo);
  }

  private static ConflictException stale() {
    return new ConflictException("COLLECTED_RESULT_CHANGED", "수집 결과 또는 매칭 후보를 다시 확인해주세요.");
  }

  private static String clean(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }
}
