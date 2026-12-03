package com.greenhouse.backend.sales.auction.application;

import com.greenhouse.backend.sales.auction.domain.AuctionAttempt;
import com.greenhouse.backend.sales.auction.domain.AuctionAttemptStatus;
import com.greenhouse.backend.sales.auction.domain.AuctionShipmentLot;
import com.greenhouse.backend.sales.auction.domain.CollectedAuctionNormalization;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher.Candidate;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher.Reason;
import com.greenhouse.backend.sales.auction.repository.AuctionAttemptRepository;
import com.greenhouse.backend.sales.auction.repository.AuctionShipmentLotRepository;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository.Current;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository.MatchingRow;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
class CollectedAuctionMatchingService {
  private static final int SNAPSHOT_LIMIT = 2_000;
  private static final int HISTORY_LOAD_BATCH = 500;
  private final CollectedAuctionResultRepository collected;
  private final AuctionShipmentLotRepository lots;
  private final AuctionAttemptRepository attempts;

  record Option(AuctionShipmentLot lot, Candidate evidence, int capacity) {}

  public record AppliedMemoSource(int page, String table, int row, boolean inherited) {}

  record Recommendation(
      List<Option> options,
      Map<Long, Integer> suggested,
      Reason reason,
      boolean incomplete,
      String correctedName,
      Long historicalLotId,
      AppliedMemoSource memoSource,
      String appliedMemo) {}

  record Snapshot(
      List<MatchingRow> rows,
      AuctionLotMatcher.Plan plan,
      Map<Long, AuctionShipmentLot> lots,
      Map<Long, List<AuctionAttempt>> histories) {}

  private record Reservation(LocalDate date, boolean failed, int quantity) {}

  Recommendation recommend(Current current, Long correctionId, long partnerId) {
    var snapshot = snapshot(current.raw().market(), partnerId);
    if (snapshot == null) return incomplete();
    return snapshot.rows().stream()
        .filter(
            row ->
                row.current().id() == current.id()
                    && row.current().observationId() == current.observationId()
                    && Objects.equals(
                        row.correction() == null ? null : row.correction().id(), correctionId))
        .findFirst()
        .map(
            target -> {
              var initial = recommendation(snapshot, target);
              return canSplit(initial) ? recommendations(snapshot).get(current.id()) : initial;
            })
        .orElseGet(CollectedAuctionMatchingService::incomplete);
  }

  Snapshot snapshot(String market, long partnerId) {
    var matching = collected.matchingRows(market, SNAPSHOT_LIMIT + 1);
    if (matching.size() > SNAPSHOT_LIMIT) return null;
    if (matching.isEmpty()) {
      return new Snapshot(
          List.of(), new AuctionLotMatcher.Plan(Map.of(), Map.of(), Map.of()), Map.of(), Map.of());
    }
    var dates = collected.matchingDates(market);
    var rows = matching.stream().map(CollectedAuctionMatchingService::row).toList();
    LocalDate first =
        rows.stream().map(AuctionLotMatcher.Row::date).min(LocalDate::compareTo).orElseThrow();
    LocalDate last =
        rows.stream().map(AuctionLotMatcher.Row::date).max(LocalDate::compareTo).orElseThrow();
    var previous = dates.stream().filter(date -> date.isBefore(first)).toList();
    // A lot older than the sixth previous auction cannot reach the earliest pending result.
    LocalDate from = first.minusDays(AuctionLotMatcher.MAX_SHIPMENT_AGE_DAYS);
    if (previous.size() >= AuctionLotMatcher.AUCTION_ROUNDS) {
      var sixthPrevious = previous.get(previous.size() - AuctionLotMatcher.AUCTION_ROUNDS);
      if (sixthPrevious.isAfter(from)) from = sixthPrevious;
    }
    var candidates =
        lots.findMatchingLots(partnerId, from, last, PageRequest.ofSize(SNAPSHOT_LIMIT + 1));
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
    var plan = AuctionLotMatcher.plan(rows, plans, dates);
    var byId = candidates.stream().collect(Collectors.toMap(AuctionShipmentLot::getId, lot -> lot));
    return new Snapshot(matching, plan, byId, histories);
  }

  Map<Long, Recommendation> recommendations(Snapshot snapshot) {
    var recommendations = new HashMap<Long, Recommendation>();
    var reserved = new HashMap<Long, List<Reservation>>();
    var unresolved = new HashMap<Long, Integer>();
    for (var target : snapshot.rows()) {
      var recommendation = recommendation(snapshot, target);
      recommendations.put(target.current().id(), recommendation);
      var row = row(target);
      recommendation
          .suggested()
          .forEach(
              (id, quantity) ->
                  reserved
                      .computeIfAbsent(id, ignored -> new ArrayList<>())
                      .add(new Reservation(row.date(), row.failed(), quantity)));
      if (recommendation.suggested().isEmpty()
          && recommendation.reason() != Reason.REVIEW_REQUIRED) {
        for (var option : recommendation.options())
          unresolved.merge(option.lot().getId(), 1, Integer::sum);
      }
    }
    for (var target : snapshot.rows()) {
      var initial = recommendations.get(target.current().id());
      if (!canSplit(initial)) continue;
      var row = row(target);
      // Each supported lot must be filled to capacity, with no other pending row claiming it.
      var split = new TreeMap<Long, Integer>();
      for (var option : initial.options()) {
        long id = option.lot().getId();
        var reservations = reserved.getOrDefault(id, List.of());
        // A sale could invalidate a later planned failure even when sale capacity is sufficient.
        if (!row.failed()
            && reservations.stream().anyMatch(r -> r.failed() && r.date().isAfter(row.date()))) {
          split.clear();
          break;
        }
        long used =
            reservations.stream()
                .filter(
                    r ->
                        r.failed()
                            ? r.date().equals(row.date())
                            : !row.failed() || !r.date().isAfter(row.date()))
                .mapToLong(Reservation::quantity)
                .sum();
        long remaining = option.capacity() - used;
        if (remaining > 0) split.put(id, (int) remaining);
      }
      var quantity = row.quantity();
      if (split.size() < 2
          || split.size() > 50
          || split.values().stream().mapToLong(Integer::longValue).sum() != quantity
          || split.keySet().stream().anyMatch(id -> unresolved.get(id) != 1)) continue;
      recommendations.put(
          target.current().id(),
          new Recommendation(
              initial.options(),
              Map.copyOf(split),
              Reason.UNIQUE_SPLIT,
              false,
              initial.correctedName(),
              null,
              initial.memoSource(),
              initial.appliedMemo()));
    }
    return recommendations;
  }

  private static boolean canSplit(Recommendation recommendation) {
    return recommendation.reason() == Reason.INSUFFICIENT_QUANTITY
        && recommendation.options().size() > 1;
  }

  private Recommendation recommendation(Snapshot snapshot, MatchingRow target) {
    var current = target.current();
    var plan = snapshot.plan();
    var histories = snapshot.histories();
    var candidateList = plan.candidates().getOrDefault(current.id(), List.of());
    var options =
        candidateList.stream()
            .map(
                evidence -> {
                  var lot = snapshot.lots().get(evidence.lotId());
                  return new Option(
                      lot,
                      evidence,
                      lot.collectedResultCapacity(
                          current.raw().auctionDate(),
                          histories.getOrDefault(lot.getId(), List.of())));
                })
            .filter(option -> option.capacity() > 0)
            .toList();
    var decision = plan.decisions().get(current.id());
    var targetRow = row(target);
    String correctedName = plan.correctedNames().getOrDefault(current.id(), targetRow.variety());
    var memoSource = memoSource(target, targetRow);
    if (decision == null)
      return new Recommendation(
          options,
          Map.of(),
          Reason.REVIEW_REQUIRED,
          false,
          correctedName,
          null,
          memoSource,
          targetRow.memo());
    if (decision.lotId() == null)
      return new Recommendation(
          options,
          Map.of(),
          decision.reason(),
          false,
          correctedName,
          null,
          memoSource,
          targetRow.memo());
    boolean currentCapacity =
        options.stream()
            .anyMatch(
                option ->
                    option.lot().getId().equals(decision.lotId())
                        && option.capacity() >= targetRow.quantity());
    boolean historical =
        !currentCapacity
            && histories.getOrDefault(decision.lotId(), List.of()).stream()
                .anyMatch(attempt -> attempt.getAuctionDate().isAfter(current.raw().auctionDate()));
    return new Recommendation(
        options,
        currentCapacity ? Map.of(decision.lotId(), targetRow.quantity()) : Map.of(),
        currentCapacity
            ? decision.reason()
            : historical ? Reason.HISTORICAL_REVIEW : Reason.INSUFFICIENT_QUANTITY,
        false,
        correctedName,
        historical ? decision.lotId() : null,
        memoSource,
        targetRow.memo());
  }

  private static AppliedMemoSource memoSource(MatchingRow source, AuctionLotMatcher.Row row) {
    if (row.memo() == null) return null;
    if (!row.inheritedMemo())
      return new AppliedMemoSource(
          source.current().page(), source.section(), source.sourceLine(), false);
    if (source.memoRow() == null) return null;
    return new AppliedMemoSource(
        source.memoPage() == null ? source.current().page() : source.memoPage(),
        source.memoTable() == null ? source.section() : source.memoTable().toString(),
        source.memoRow(),
        true);
  }

  private static Map<LocalDate, Integer> quantities(List<AuctionAttempt> history, boolean failed) {
    var quantities = new TreeMap<LocalDate, Integer>();
    for (var attempt : history) {
      if (attempt.getAttemptStatus() == AuctionAttemptStatus.RETURN_INFERRED) continue;
      for (var line : attempt.getResultLines()) {
        if ((line.getAmount() == 0) == failed)
          quantities.merge(attempt.getAuctionDate(), line.getQuantity(), Math::addExact);
      }
    }
    return quantities;
  }

  private static AuctionLotMatcher.Row row(MatchingRow match) {
    var source = match.current();
    boolean corrected = match.correction() != null;
    var values = corrected ? match.correction().values() : source.raw();
    String memo = values.memo();
    boolean inherited =
        !corrected
            && "음성".equals(values.market())
            && memo == null
            && !values.reviewFields().contains("memo")
            && !values.reviewFields().contains("itemName")
            && match.inheritedMemo() != null;
    if (inherited) memo = match.inheritedMemo();
    boolean eligible =
        !source.identityChanged()
            && values.hasBusinessIdentity()
            && values.hasUsableQuantityAndAmount()
            && (corrected || "MATCH_PENDING".equals(source.status()) && !match.varietyUnreadable())
            && !CollectedAuctionNormalization.compare(values, memo).conflictingGrade();
    return new AuctionLotMatcher.Row(
        source.id(),
        values.market(),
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
        inherited,
        corrected ? null : match.ocrNameCandidate(),
        values.quantity() == null || values.quantity() > Integer.MAX_VALUE
            ? 0
            : values.quantity().intValue(),
        values.unitPrice(),
        Long.valueOf(0).equals(values.saleAmount()),
        eligible);
  }

  private static Recommendation incomplete() {
    return new Recommendation(
        List.of(), Map.of(), Reason.SEARCH_LIMIT, true, null, null, null, null);
  }
}
