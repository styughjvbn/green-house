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
import com.greenhouse.backend.sales.auction.domain.matching.AutomaticReviewReason;
import com.greenhouse.backend.sales.auction.repository.AuctionAttemptRepository;
import com.greenhouse.backend.sales.auction.repository.AuctionResultLineRepository;
import com.greenhouse.backend.sales.auction.repository.AuctionShipmentLotRepository;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository.Current;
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
import java.util.LinkedHashSet;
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
  private final AuctionMatchingRulesService rules;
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

  public static final int WORKSPACE_BATCH_LIMIT = 50;

  public record MatchingResultSelection(
      @Positive long resultId, @Positive long observationId, Long correctionId) {}

  public record ConfirmMatchingWorkspace(
      @Positive long lotId,
      @NotEmpty @Size(max = WORKSPACE_BATCH_LIMIT)
          List<@NotNull @Valid MatchingResultSelection> results) {}

  public record MatchingWorkspaceConfirmation(int confirmedCount) {}

  public record MatchingSelectionIssue(
      Long resultId,
      String auctionNumber,
      MatchingSelectionReason reason,
      List<String> readingChecks) {}

  public record MatchingSelectionCheck(
      boolean confirmable,
      long quantity,
      int availableQuantity,
      List<MatchingSelectionIssue> issues) {}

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
      AppliedMemoSource appliedMemoSource,
      Long matchingRulesVersion,
      List<AutomaticReviewReason> automaticReviewReasons) {}

  public CollectedAuctionResultDetail detail(long id) {
    return detail(collected.get(id));
  }

  private CollectedAuctionResultDetail detail(Current result) {
    var correction = collected.latestCorrection(result.observationId());
    var values = correction == null ? result.raw() : correction.values();
    var comparison = CollectedAuctionNormalization.compare(values, values.memo());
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
    boolean v4 = correctable && V4_MARKETS.contains(values.market());
    var ranked =
        v4 ? matching.recommend(result, correction == null ? null : correction.id(), market) : null;
    var reviewReasons =
        ranked == null || ranked.automaticReviewReasons().isEmpty()
            ? result.automaticReviewReasons()
            : ranked.automaticReviewReasons();
    List<CollectedAuctionCandidate> matches;
    List<CollectedAuctionAllocation> suggested = List.of();
    if (ranked != null && ranked.reason() != Reason.SEARCH_LIMIT) {
      matches = candidates(ranked);
      suggested = suggested(ranked);
      comparison = comparison(values, ranked);
    } else if (correctable) {
      if (correction == null) {
        var originals =
            collected.documentRows(
                List.of(result.observationId()),
                CollectedAuctionMatchingService.DOCUMENT_CONTEXT_LIMIT + 1);
        if (originals.size() <= CollectedAuctionMatchingService.DOCUMENT_CONTEXT_LIMIT) {
          var context = AuctionDocumentContext.read(originals);
          var configuration = rules.current();
          var memo =
              context.inheritedMemos(configuration::inheritsMemo).get(result.observationId());
          comparison =
              CollectedAuctionNormalization.compare(
                  values,
                  memo == null ? values.memo() : memo.value(),
                  context.correctedNames().getOrDefault(result.observationId(), values.itemName()));
        }
      }
      matches = findCandidates(values, market, comparison);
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
        reviewReasons.isEmpty() ? result.status() : "REVIEW_REQUIRED",
        matches,
        confirmable ? suggested : List.of(),
        allocations,
        confirmable && !matches.isEmpty(),
        correctable,
        ranked == null ? null : ranked.reason(),
        ranked == null ? null : ranked.historicalLotId(),
        ranked == null ? null : ranked.memoSource(),
        ranked == null ? null : ranked.rulesVersion(),
        reviewReasons);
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
    return detail(collected.get(id));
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
            != values.quantity()) throw new IllegalArgumentException("출하 품목과 배분 수량 합계를 확인해 주세요.");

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
            detail.matchingRulesVersion(),
            chosen,
            allocations,
            false,
            detail.automaticReviewReasons()),
        actor);
    return detail(collected.get(id));
  }

  @Transactional
  public MatchingWorkspaceConfirmation confirmWorkspace(
      long referenceLotId, ConfirmMatchingWorkspace request, String actor) {
    var reference =
        lots.findWithDetailsById(referenceLotId).orElseThrow(CollectedAuctionReviewService::stale);
    return confirmWorkspace(
        request,
        actor,
        reference.getShipment().getAuctionHouseId(),
        reference.getShipment().getShipmentDate());
  }

  @Transactional
  public MatchingWorkspaceConfirmation confirmWorkspace(
      ConfirmMatchingWorkspace request, String actor) {
    return confirmWorkspace(request, actor, null, null);
  }

  private MatchingWorkspaceConfirmation confirmWorkspace(
      ConfirmMatchingWorkspace request,
      String actor,
      Long referencePartnerId,
      LocalDate referenceDate) {
    var target =
        lots.findWithDetailsById(request.lotId()).orElseThrow(CollectedAuctionReviewService::stale);
    var partnerId = target.getShipment().getAuctionHouseId();
    var shipmentDate = target.getShipment().getShipmentDate();
    var market = partners.getInfo(partnerId).name();
    if ((referenceDate != null
            && (!partnerId.equals(referencePartnerId)
                || shipmentDate.isBefore(referenceDate.minusMonths(1))
                || shipmentDate.isAfter(referenceDate.plusMonths(1))))
        || !Objects.equals(marketId(market), partnerId)) throw stale();

    var selections =
        request.results().stream()
            .sorted(Comparator.comparingLong(MatchingResultSelection::resultId))
            .toList();
    if (selections.stream().map(MatchingResultSelection::resultId).distinct().count()
        != selections.size()) throw new IllegalArgumentException("같은 경매 결과는 한 번만 선택할 수 있습니다.");
    var pending = new ArrayList<PendingConfirmation>();
    for (var selection : selections) {
      var current = lock(selection.resultId());
      var correction = collected.latestCorrection(current.observationId());
      var correctionId = correction == null ? null : correction.id();
      if (current.observationId() != selection.observationId()
          || !Objects.equals(correctionId, selection.correctionId())) throw stale();
      var values = correction == null ? current.raw() : correction.values();
      if (current.confirmedObservationId() != null) {
        var saved = collected.allocations(current.id());
        if (current.confirmedObservationId().equals(selection.observationId())
            && saved.size() == 1
            && saved.getFirst().lotId() == request.lotId()) continue;
        throw stale();
      }
      var issues =
          AuctionMatchingSelectionPolicy.resultIssues(
              current, values, correctionId, market, shipmentDate);
      if (issues.stream().anyMatch(AuctionMatchingSelectionPolicy.STALE::contains)) throw stale();
      var auctionDate = values.auctionDate();
      if ((referenceDate != null
              && (auctionDate.isBefore(referenceDate)
                  || auctionDate.isAfter(referenceDate.plusMonths(1))))
          || issues.stream().anyMatch(AuctionMatchingSelectionPolicy.OUTSIDE_WINDOW::contains))
        throw new ConflictException(
            "COLLECTED_RESULT_OUTSIDE_MATCHING_WINDOW", "선택한 경매 결과의 날짜와 출하 품목의 출하일을 확인해 주세요.");
      var allocation = new CollectedAuctionAllocation(target.getId(), values.quantity().intValue());
      pending.add(
          new PendingConfirmation(
              current,
              new ConfirmationSnapshot(
                  values,
                  CollectedAuctionNormalization.compare(values, values.memo()),
                  null,
                  null,
                  null,
                  List.of(),
                  List.of(allocation),
                  false,
                  current.automaticReviewReasons())));
    }
    pending.sort(Comparator.comparing(p -> p.confirmation().values().auctionDate()));
    if (!pending.isEmpty()) saveConfirmations(pending, partnerId, actor);
    return new MatchingWorkspaceConfirmation(selections.size());
  }

  /** 대사 화면에서 확정 전에 선택 조합을 검사한다. 확정 요청은 같은 정책으로 다시 검증한다. */
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public MatchingSelectionCheck checkWorkspace(long lotId, List<Long> resultIds) {
    if (resultIds.isEmpty() || resultIds.size() > WORKSPACE_BATCH_LIMIT)
      throw new IllegalArgumentException("경매 결과를 1건 이상 50건 이하로 선택해 주세요.");
    if (resultIds.stream().distinct().count() != resultIds.size())
      throw new IllegalArgumentException("같은 경매 결과는 한 번만 선택할 수 있습니다.");
    var lot =
        lots.findWithDetailsById(lotId)
            .orElseThrow(() -> new NotFoundException("출하 품목을 찾을 수 없습니다."));
    var shipment = lot.getShipment();
    var market = partners.getInfo(shipment.getAuctionHouseId()).name();
    boolean hasSlip =
        documents
            .findDocumentIdsByShipmentIds(List.of(shipment.getId()))
            .containsKey(shipment.getId());
    var issues = new ArrayList<MatchingSelectionIssue>();
    if (!AuctionMatchingSelectionPolicy.lotSelectable(lot, hasSlip))
      issues.add(
          new MatchingSelectionIssue(
              null, null, MatchingSelectionReason.LOT_NOT_SELECTABLE, List.of()));
    var rows =
        collected.workspaceRowsByIds(resultIds).stream()
            .collect(Collectors.toMap(row -> row.current().id(), row -> row));
    long quantity = 0;
    for (var resultId : resultIds) {
      var row = rows.get(resultId);
      if (row == null) throw new NotFoundException("수집 경매 결과를 찾을 수 없습니다.");
      var values = row.values();
      quantity += values.quantity() == null ? 0 : values.quantity();
      for (var reason :
          AuctionMatchingSelectionPolicy.resultIssues(
              row.current(), values, row.correctionId(), market, shipment.getShipmentDate()))
        issues.add(
            new MatchingSelectionIssue(
                resultId,
                values.auctionNumber(),
                reason,
                reason == MatchingSelectionReason.RESULT_READING_REVIEW
                    ? readingChecks(values)
                    : List.of()));
    }
    int available = lot.getWaitingQuantity();
    if (quantity > available)
      issues.add(
          new MatchingSelectionIssue(
              null, null, MatchingSelectionReason.QUANTITY_EXCEEDED, List.of()));
    return new MatchingSelectionCheck(issues.isEmpty(), quantity, available, List.copyOf(issues));
  }

  private static List<String> readingChecks(CollectedAuctionRow values) {
    var checks = new LinkedHashSet<String>(values.reviewFields());
    checks.addAll(values.checks());
    return List.copyOf(checks);
  }

  record AutomaticMatchPlan(
      List<AutomaticMatch> matches,
      List<AutomaticReview> reviews,
      boolean searchLimitReached,
      long rulesVersion) {}

  record AutomaticMatch(
      Current source, Long correctionId, long marketId, ConfirmationSnapshot confirmation) {}

  record AutomaticReview(Current source, Long correctionId, List<AutomaticReviewReason> reasons) {}

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  AutomaticMatchPlan planAutomaticMatches() {
    var matches = new ArrayList<AutomaticMatch>();
    var reviews = new ArrayList<AutomaticReview>();
    boolean searchLimitReached = false;
    var configuration = rules.current();
    for (var venue : V4_MARKETS) {
      var market = marketId(venue);
      if (market == null) continue;
      var snapshot = matching.snapshot(venue, market, configuration);
      if (snapshot == null) {
        searchLimitReached = true;
        continue;
      }
      for (var row : snapshot.rows()) {
        var ranked = matching.recommendation(snapshot, row);
        var correction = row.correction();
        Long correctionId = correction == null ? null : correction.id();
        var reasons = ranked.automaticReviewReasons();
        if (!reasons.isEmpty()) {
          reviews.add(new AutomaticReview(row.current(), correctionId, reasons));
          continue;
        }
        if (ranked.suggested().isEmpty()) {
          if (!row.current().automaticReviewReasons().isEmpty())
            reviews.add(new AutomaticReview(row.current(), correctionId, reasons));
          continue;
        }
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
                correctionId,
                market,
                new ConfirmationSnapshot(
                    values,
                    comparison,
                    ranked.reason(),
                    ranked.memoSource(),
                    ranked.rulesVersion(),
                    chosen,
                    allocations,
                    true,
                    List.of())));
      }
    }
    matches.sort(
        Comparator.comparing((AutomaticMatch match) -> match.source().raw().auctionDate())
            .thenComparing(match -> match.confirmation().values().saleAmount() == 0)
            .thenComparingLong(match -> match.source().id()));
    return new AutomaticMatchPlan(
        List.copyOf(matches), List.copyOf(reviews), searchLimitReached, configuration.version());
  }

  @Transactional
  boolean confirmAutomaticMatch(AutomaticMatch match, String actor) {
    var current = lock(match.source().id());
    if (!canApplyAutomaticPlan(current, match.source(), match.correctionId())) return false;
    saveConfirmation(current, match.marketId(), match.confirmation(), actor);
    return true;
  }

  @Transactional
  boolean recordAutomaticReview(AutomaticReview review, long rulesVersion) {
    var current = lock(review.source().id());
    return canApplyAutomaticPlan(current, review.source(), review.correctionId())
        && collected.recordMatchReview(
            current, review.correctionId(), rulesVersion, review.reasons());
  }

  private boolean canApplyAutomaticPlan(Current current, Current expected, Long correctionId) {
    if (current.confirmedObservationId() != null
        || current.observationId() != expected.observationId()
        || !current.status().equals(expected.status())
        || !current.automaticReviewReasons().equals(expected.automaticReviewReasons())
        || current.identityChanged()) return false;
    var correction = collected.latestCorrection(current.observationId());
    return Objects.equals(correction == null ? null : correction.id(), correctionId);
  }

  private void saveConfirmation(
      Current current, Long market, ConfirmationSnapshot confirmation, String actor) {
    saveConfirmations(List.of(new PendingConfirmation(current, confirmation)), market, actor);
  }

  private record PendingConfirmation(Current current, ConfirmationSnapshot confirmation) {}

  private record SavedAllocation(
      long resultId, CollectedAuctionAllocation allocation, AuctionResultLine line) {}

  private void saveConfirmations(List<PendingConfirmation> pending, Long market, String actor) {
    var lotIds =
        pending.stream()
            .flatMap(p -> p.confirmation().allocations().stream())
            .map(CollectedAuctionAllocation::lotId)
            .distinct()
            .sorted()
            .toList();
    var targets = documents.lockForLots(lotIds);
    var lockedLots = new LinkedHashMap<Long, AuctionShipmentLot>();
    for (var lotId : lotIds) {
      var lot = lots.findForUpdateById(lotId).orElseThrow(CollectedAuctionReviewService::stale);
      entityManager.refresh(lot, LockModeType.PESSIMISTIC_WRITE);
      if (!lot.getShipment().getAuctionHouseId().equals(market)) throw stale();
      lockedLots.put(lotId, lot);
    }
    var saved = new ArrayList<SavedAllocation>();
    var at = TimeConfig.utcNow(clock);
    for (var item : pending) {
      var confirmation = item.confirmation();
      var values = confirmation.values();
      for (var allocation : confirmation.allocations()) {
        var line =
            lockedLots
                .get(allocation.lotId())
                .recordCollectedResult(
                    values.auctionDate(),
                    allocation.quantity(),
                    values.unitPrice() == null ? 0 : values.unitPrice().intValue(),
                    values.grade(),
                    confirmation.comparison().memo(),
                    at,
                    confirmation.automatic());
        saved.add(new SavedAllocation(item.current().id(), allocation, line));
      }
    }
    lots.flush();
    saved.forEach(
        item ->
            collected.allocate(
                item.resultId(),
                item.allocation().lotId(),
                item.line().getId(),
                item.allocation().quantity()));
    for (var target : targets) {
      documents.updateGrossAmount(
          target.documentId(), lines.sumGrossAmountByLotIds(target.lotIds()));
    }
    pending.forEach(item -> collected.confirm(item.current(), at, actor, item.confirmation()));
  }

  record ConfirmationSnapshot(
      CollectedAuctionRow values,
      Comparison comparison,
      Reason recommendationReason,
      AppliedMemoSource appliedMemoSource,
      Long matchingRulesVersion,
      List<CollectedAuctionCandidate> candidates,
      List<CollectedAuctionAllocation> allocations,
      boolean automatic,
      List<AutomaticReviewReason> automaticReviewReasons) {}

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

  private List<CollectedAuctionCandidate> findCandidates(
      CollectedAuctionRow values, long market, Comparison comparison) {
    if (comparison.name() == null) return List.of();
    var end = values.shipmentDate() == null ? values.auctionDate() : values.shipmentDate();
    var start = values.auctionDate().minusDays(AuctionLotMatcher.MAX_SHIPMENT_AGE_DAYS);
    if (end.isAfter(values.auctionDate()) || end.isBefore(start)) return List.of();
    if (values.shipmentDate() != null) start = end;
    var rows =
        lots.findCollectedCandidates(
            List.of(market), start, end, PageRequest.ofSize(CANDIDATE_LIMIT + 1));
    // An incomplete candidate set must not present a misleading unique suggestion.
    if (rows.size() > CANDIDATE_LIMIT) return List.of();
    var matchingLots =
        rows.stream().filter(lot -> matchesName(values.market(), comparison.name(), lot)).toList();
    if (matchingLots.isEmpty()) return List.of();
    var history =
        attempts
            .findAllWithResultLinesByLotIdIn(
                matchingLots.stream().map(AuctionShipmentLot::getId).toList())
            .stream()
            .collect(Collectors.groupingBy(attempt -> attempt.getShipmentLot().getId()));
    var comparisonGrade = AuctionGrade.parse(comparison.normalizedGrade());
    return matchingLots.stream()
        .map(
            lot -> {
              var lotGrade = AuctionGrade.parse(lot.getShipmentGrade());
              boolean gradeMatches = comparisonGrade != null && comparisonGrade.matches(lotGrade);
              var attempts = history.getOrDefault(lot.getId(), List.of());
              return new CollectedAuctionCandidate(
                  lot.getId(),
                  lot.getShipment().getShipmentDate(),
                  lot.getVarietyName(),
                  lot.getShipmentGrade(),
                  values.saleAmount() != null && values.saleAmount() > 0
                      ? lot.collectedSaleCapacity(values.auctionDate(), attempts)
                      : lot.collectedResultCapacity(values.auctionDate(), attempts),
                  gradeMatches,
                  null,
                  null,
                  lotGrade == null ? null : lotGrade.normalized());
            })
        .filter(candidate -> candidate.availableQuantity() > 0)
        .sorted(
            Comparator.comparing(CollectedAuctionCandidate::gradeMatches)
                .reversed()
                .thenComparing(CollectedAuctionCandidate::shipmentDate, Comparator.reverseOrder())
                .thenComparing(CollectedAuctionCandidate::lotId))
        .toList();
  }

  private boolean matchesName(String market, String name, AuctionShipmentLot lot) {
    String key = CollectedAuctionNormalization.nameKey(name);
    String variety = CollectedAuctionNormalization.nameKey(lot.getVarietyName());
    return !key.isEmpty()
        && (key.equals(variety)
            || key.equals(CollectedAuctionNormalization.nameKey(lot.getItemName()))
            || ("유통(양재)".equals(market) && "퍼플".equals(key) && "미니퍼플".equals(variety)));
  }

  private static ConflictException stale() {
    return new ConflictException("COLLECTED_RESULT_CHANGED", "수집 결과 또는 매칭 후보를 다시 확인해주세요.");
  }

  private static String clean(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }
}
