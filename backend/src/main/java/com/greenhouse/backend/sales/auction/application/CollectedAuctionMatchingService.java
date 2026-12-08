package com.greenhouse.backend.sales.auction.application;

import com.greenhouse.backend.farm.api.variety.VarietySearchApi;
import com.greenhouse.backend.sales.auction.domain.AuctionAttempt;
import com.greenhouse.backend.sales.auction.domain.AuctionAttemptStatus;
import com.greenhouse.backend.sales.auction.domain.AuctionShipmentLot;
import com.greenhouse.backend.sales.auction.domain.CollectedAuctionNormalization;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher.Candidate;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher.Reason;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionMatchingRules;
import com.greenhouse.backend.sales.auction.domain.matching.AutomaticReviewReason;
import com.greenhouse.backend.sales.auction.repository.AtAuctionObservationRepository;
import com.greenhouse.backend.sales.auction.repository.AuctionAttemptRepository;
import com.greenhouse.backend.sales.auction.repository.AuctionShipmentLotRepository;
import com.greenhouse.backend.sales.auction.repository.AuctionShipmentLotRepositoryCustom.ShipmentWindow;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository.Current;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository.MatchingRow;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
class CollectedAuctionMatchingService {
  private static final int SNAPSHOT_LIMIT = 2_000;
  static final int DOCUMENT_CONTEXT_LIMIT = 16_000;
  private static final int HISTORY_LOAD_BATCH = 500;
  private final CollectedAuctionResultRepository collected;
  private final AtAuctionObservationRepository auctionDays;
  private final AuctionShipmentLotRepository lots;
  private final AuctionAttemptRepository attempts;
  private final VarietySearchApi varieties;
  private final AuctionMatchingRulesService rules;

  record Option(AuctionShipmentLot lot, Candidate evidence, int capacity) {}

  public record AppliedMemoSource(int page, String table, int row, boolean inherited) {}

  record Recommendation(
      List<Option> options,
      Map<Long, Integer> suggested,
      Reason reason,
      String correctedName,
      Long historicalLotId,
      AppliedMemoSource memoSource,
      String appliedMemo,
      Long rulesVersion,
      List<AutomaticReviewReason> automaticReviewReasons) {}

  record Snapshot(
      List<MatchingRow> rows,
      AuctionLotMatcher.Plan plan,
      Map<Long, AuctionShipmentLot> lots,
      Map<Long, List<AuctionAttempt>> histories,
      Map<Long, AuctionDocumentContext.InheritedMemo> appliedContext,
      long rulesVersion) {}

  Recommendation recommend(Current current, Long correctionId, long partnerId) {
    var snapshot = snapshot(current.raw().market(), partnerId, rules.current());
    if (snapshot == null) return incomplete();
    return snapshot.rows().stream()
        .filter(
            row ->
                row.current().id() == current.id()
                    && row.current().observationId() == current.observationId()
                    && Objects.equals(
                        row.correction() == null ? null : row.correction().id(), correctionId))
        .findFirst()
        .map(target -> recommendation(snapshot, target))
        .orElseGet(CollectedAuctionMatchingService::incomplete);
  }

  Snapshot snapshot(String market, long partnerId, AuctionMatchingRules configuration) {
    var matching = collected.matchingRows(market, SNAPSHOT_LIMIT + 1);
    if (matching.size() > SNAPSHOT_LIMIT) return null;
    if (matching.isEmpty()) {
      return new Snapshot(
          List.of(),
          new AuctionLotMatcher.Plan(Map.of(), Map.of(), Map.of(), Map.of()),
          Map.of(),
          Map.of(),
          Map.of(),
          configuration.version());
    }
    var confirmedDates = new TreeSet<>(collected.matchingDates(market));
    var dateRange =
        matching.stream().map(row -> row.current().raw().auctionDate()).sorted().toList();
    confirmedDates.addAll(
        auctionDays.confirmedDates(
            partnerId,
            dateRange.getFirst().minusDays(AuctionLotMatcher.MAX_SHIPMENT_AGE_DAYS),
            dateRange.getLast()));
    var dates = List.copyOf(confirmedDates);
    var originals =
        collected.documentRows(
            matching.stream().map(row -> row.current().observationId()).toList(),
            DOCUMENT_CONTEXT_LIMIT + 1);
    if (originals.size() > DOCUMENT_CONTEXT_LIMIT) return null;
    var context = AuctionDocumentContext.read(originals);
    var rows =
        matching.stream()
            .map(
                row ->
                    row(row, market, context.correctedNames().get(row.current().observationId())))
            .toList();
    var candidates =
        lots.findMatchingLots(
            partnerId,
            shipmentWindows(rows, dates, configuration.forMarket(market).maxRounds()),
            SNAPSHOT_LIMIT + 1);
    if (candidates.size() > SNAPSHOT_LIMIT) return null;
    var ids = candidates.stream().map(AuctionShipmentLot::getId).toList();
    var histories = new HashMap<Long, List<AuctionAttempt>>();
    for (int index = 0; index < ids.size(); index += HISTORY_LOAD_BATCH) {
      var batch =
          attempts.findAllWithResultLinesByLotIdIn(
              ids.subList(index, Math.min(index + HISTORY_LOAD_BATCH, ids.size())));
      histories.putAll(
          batch.stream()
              .collect(Collectors.groupingBy(attempt -> attempt.getShipmentLot().getId())));
    }
    var plans =
        candidates.stream()
            .map(
                lot -> {
                  var history = histories.getOrDefault(lot.getId(), List.of());
                  boolean unavailable = !lot.isCollectedMatchingAvailable();
                  return new AuctionLotMatcher.Lot(
                      lot.getId(),
                      lot.getShipment().getShipmentDate(),
                      lot.getItemName(),
                      lot.getVarietyName(),
                      lot.getShipmentGrade(),
                      lot.getShippedQuantity(),
                      unavailable ? 0 : lot.getWaitingQuantity(),
                      quantities(history, false),
                      quantities(history, true));
                })
            .toList();
    var byId = candidates.stream().collect(Collectors.toMap(AuctionShipmentLot::getId, lot -> lot));
    var appliedContext = new HashMap<Long, AuctionDocumentContext.InheritedMemo>();
    var capacity = new HashMap<LocalDate, Map<Long, Integer>>();
    var plan =
        AuctionLotMatcher.plan(
            rows,
            plans,
            dates,
            varieties.findGenera(),
            varieties.findRegisteredNames(),
            () -> {
              appliedContext.putAll(context.inheritedMemos(configuration::inheritsMemo));
              var memosByResult = new HashMap<Long, String>();
              for (var target : matching) {
                var memo = appliedContext.get(target.current().observationId());
                if (memo != null && target.correction() == null)
                  memosByResult.put(target.current().id(), memo.value());
              }
              return memosByResult;
            },
            (id, date) ->
                capacity
                    .computeIfAbsent(date, ignored -> new HashMap<>())
                    .computeIfAbsent(
                        id,
                        ignored ->
                            byId.get(id)
                                .collectedResultCapacity(
                                    date, histories.getOrDefault(id, List.of()))),
            configuration);
    return new Snapshot(matching, plan, byId, histories, appliedContext, configuration.version());
  }

  private static List<ShipmentWindow> shipmentWindows(
      List<AuctionLotMatcher.Row> rows, List<LocalDate> dates, int maxRounds) {
    var starts = new TreeMap<LocalDate, LocalDate>();
    for (var row : rows) {
      int round = Collections.binarySearch(dates, row.date());
      if (round < 0 || row.dispatch() != null && row.dispatch().isAfter(row.date())) continue;
      var from = row.date().minusDays(AuctionLotMatcher.MAX_SHIPMENT_AGE_DAYS);
      if (round >= maxRounds) {
        var previous = dates.get(round - maxRounds);
        if (previous.isAfter(from)) from = previous;
      }
      var before =
          row.dispatch() != null && row.dispatch().isBefore(row.date())
              ? row.dispatch().plusDays(1)
              : row.date();
      if (from.isBefore(before)) starts.merge(from, before, (a, b) -> a.isAfter(b) ? a : b);
    }
    var merged = new ArrayList<ShipmentWindow>();
    starts.forEach(
        (from, before) -> {
          if (merged.isEmpty() || from.isAfter(merged.getLast().before())) {
            merged.add(new ShipmentWindow(from, before));
          } else if (before.isAfter(merged.getLast().before())) {
            merged.set(merged.size() - 1, new ShipmentWindow(merged.getLast().from(), before));
          }
        });
    return merged;
  }

  Recommendation recommendation(Snapshot snapshot, MatchingRow target) {
    var current = target.current();
    var plan = snapshot.plan();
    var histories = snapshot.histories();
    var candidateList = plan.candidates().getOrDefault(current.id(), List.of());
    var targetRow = plan.interpretations().get(current.id());
    var options =
        candidateList.stream()
            .map(
                evidence -> {
                  var lot = snapshot.lots().get(evidence.lotId());
                  var history = histories.getOrDefault(lot.getId(), List.of());
                  return new Option(
                      lot,
                      evidence,
                      targetRow.failed()
                          ? lot.collectedResultCapacity(targetRow.date(), history)
                          : lot.collectedSaleCapacity(targetRow.date(), history));
                })
            .filter(option -> option.capacity() > 0)
            .toList();
    var decision = plan.decisions().get(current.id());
    var memoSource = memoSource(snapshot, target, targetRow);
    var reason = decision.reason();
    Long historical = null;
    if (reason == Reason.INSUFFICIENT_QUANTITY) {
      var historicalCandidates =
          options.isEmpty() ? candidateList.stream() : options.stream().map(Option::evidence);
      historical =
          historicalCandidates
              .map(Candidate::lotId)
              .filter(
                  id ->
                      histories.getOrDefault(id, List.of()).stream()
                          .anyMatch(attempt -> attempt.getAuctionDate().isAfter(targetRow.date())))
              .findFirst()
              .orElse(null);
      if (historical != null) reason = Reason.HISTORICAL_REVIEW;
    }
    return new Recommendation(
        options,
        decision.allocations(),
        reason,
        targetRow.variety() == null ? targetRow.item() : targetRow.variety(),
        historical,
        memoSource,
        targetRow.memo(),
        snapshot.rulesVersion(),
        reason == Reason.HISTORICAL_REVIEW
            ? List.of(AutomaticReviewReason.HISTORICAL_ALLOCATION)
            : plan.automaticReviews().getOrDefault(current.id(), List.of()));
  }

  private static AppliedMemoSource memoSource(
      Snapshot snapshot, MatchingRow source, AuctionLotMatcher.Row row) {
    if (row.memo() == null) return null;
    if (!row.inheritedMemo())
      return new AppliedMemoSource(
          source.current().page(), source.section(), source.sourceLine(), false);
    var inherited = snapshot.appliedContext().get(source.current().observationId());
    return new AppliedMemoSource(inherited.page(), inherited.table(), inherited.line(), true);
  }

  private static Map<LocalDate, Integer> quantities(List<AuctionAttempt> history, boolean failed) {
    var quantities = new TreeMap<LocalDate, Integer>();
    for (var attempt : history) {
      if (attempt.getAttemptStatus() == AuctionAttemptStatus.RETURN_INFERRED) continue;
      for (var line : attempt.getResultLines()) {
        if (!line.isUnconfirmedInferredFailure() && (line.getAmount() == 0) == failed)
          quantities.merge(attempt.getAuctionDate(), line.getQuantity(), Math::addExact);
      }
    }
    return quantities;
  }

  private static AuctionLotMatcher.Row row(
      MatchingRow match, String market, String ocrNameCandidate) {
    var source = match.current();
    boolean corrected = match.correction() != null;
    var values = corrected ? match.correction().values() : source.raw();
    String memo = values.memo();
    boolean eligible =
        !source.identityChanged()
            && values.hasBusinessIdentity()
            && values.hasUsableQuantityAndAmount()
            && (corrected || "MATCH_PENDING".equals(source.status()) && !match.varietyUnreadable())
            && !CollectedAuctionNormalization.compare(values, memo).conflictingGrade();
    return new AuctionLotMatcher.Row(
        source.id(),
        market,
        values.auctionDate(),
        values.shipmentDate(),
        values.auctionNumber(),
        source.documentId() + "/" + source.version(),
        source.page() + ":" + match.section(),
        match.sourceLine(),
        values.itemName(),
        corrected ? null : match.printedVariety(),
        values.grade(),
        values.quality(),
        memo,
        false,
        corrected ? null : ocrNameCandidate,
        values.quantity() == null || values.quantity() > Integer.MAX_VALUE
            ? 0
            : values.quantity().intValue(),
        values.unitPrice(),
        Long.valueOf(0).equals(values.saleAmount()),
        eligible);
  }

  private static Recommendation incomplete() {
    return new Recommendation(
        List.of(), Map.of(), Reason.SEARCH_LIMIT, null, null, null, null, null, List.of());
  }
}
