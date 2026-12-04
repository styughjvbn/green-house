package com.greenhouse.backend.sales.auction.domain.matching;

import static com.greenhouse.backend.sales.auction.domain.matching.AuctionMatchEvidence.*;
import static com.greenhouse.backend.sales.auction.domain.matching.AuctionMatchingRules.comparisonKey;

import com.greenhouse.backend.sales.auction.domain.AuctionGrade;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.function.BiFunction;
import java.util.function.LongToIntFunction;
import java.util.function.Supplier;

/**
 * Computes suggestions from a snapshot. The application confirms them against the current ledger.
 */
public final class AuctionLotMatcher {
  public static final int MAX_SHIPMENT_AGE_DAYS = 30;

  private AuctionLotMatcher() {}

  public record Lot(
      long id,
      LocalDate shipmentDate,
      String family,
      String variety,
      String grade,
      int shipped,
      int available,
      Map<LocalDate, Integer> sold,
      Map<LocalDate, Integer> failed) {}

  public record Row(
      long id,
      String venue,
      LocalDate date,
      LocalDate dispatch,
      String number,
      String document,
      String section,
      int line,
      String item,
      String variety,
      String grade,
      String quality,
      String memo,
      boolean inheritedMemo,
      String ocrNameCandidate,
      int quantity,
      Long unitPrice,
      boolean failed,
      boolean eligible) {

    private Row withItem(String name) {
      return new Row(
          id,
          venue,
          date,
          dispatch,
          number,
          document,
          section,
          line,
          name,
          variety,
          grade,
          quality,
          memo,
          inheritedMemo,
          null,
          quantity,
          unitPrice,
          failed,
          eligible);
    }

    private Row withInheritedMemo(String value) {
      return new Row(
          id, venue, date, dispatch, number, document, section, line, item, variety, grade, quality,
          value, true, null, quantity, unitPrice, failed, eligible);
    }
  }

  public enum Reason {
    UNIQUE_SPLIT,
    COMMON_FEASIBLE_BATCH,
    UNIQUE_FAILED_CANDIDATE,
    NO_CANDIDATES,
    INSUFFICIENT_QUANTITY,
    MULTIPLE_ALLOCATIONS,
    SEARCH_LIMIT,
    HISTORICAL_REVIEW,
    REVIEW_REQUIRED
  }

  public record Candidate(
      long lotId, int round, long gap, int strength, boolean gradeMatches, boolean extended) {}

  public record Decision(Map<Long, Integer> allocations, Reason reason) {}

  public record Plan(
      Map<Long, List<Candidate>> candidates,
      Map<Long, Decision> decisions,
      Map<Long, Row> interpretations,
      Map<Long, List<AutomaticReviewReason>> automaticReviews) {}

  private static final Comparator<Row> SOURCE_ORDER =
      Comparator.comparing(Row::date)
          .thenComparing(Row::document)
          .thenComparing(Row::section)
          .thenComparingInt(Row::line)
          .thenComparingLong(Row::id);
  private static final Comparator<Candidate> PRIORITY =
      Comparator.comparingLong(Candidate::gap).thenComparingInt(Candidate::strength);
  private static final Comparator<Candidate> SALE_PRIORITY =
      Comparator.comparing(Candidate::extended).thenComparing(PRIORITY);

  private record Group(List<Row> rows, List<Long> ids, long quantity) {
    long key() {
      return rows.getFirst().id();
    }
  }

  private record LotIndex(
      Map<String, List<Lot>> varieties,
      Map<String, List<Lot>> families,
      Map<String, List<Lot>> printedFamilies,
      AuctionMatchEvidence evidence) {

    static LotIndex of(List<Lot> lots, AuctionMatchEvidence evidence) {
      var index = new LotIndex(new HashMap<>(), new HashMap<>(), new HashMap<>(), evidence);
      for (var lot : lots) {
        indexLot(index.varieties(), evidence.variety(lot.variety()), lot);
        indexLot(index.families(), family(lot.family()), lot);
        indexLot(index.printedFamilies(), comparisonKey(lot.family()), lot);
      }
      return index;
    }

    List<Lot> candidates(Row row, Reading reading, String requiredGenus) {
      if (!requiredGenus.isEmpty()) return printedFamilies.getOrDefault(requiredGenus, List.of());
      var selected = new LinkedHashMap<Long, Lot>();
      for (var name : reading.names()) add(selected, varieties, name);
      if (reading.weakPurple()) add(selected, varieties, "미니퍼플");
      if (reading.broad() || reading.inherited() || reading.names().contains("혼합"))
        add(selected, families, reading.family());
      if (reading.names().contains(evidence.variety(row.item())))
        add(selected, printedFamilies, comparisonKey(row.item()));
      return List.copyOf(selected.values());
    }

    private static void indexLot(Map<String, List<Lot>> index, String value, Lot lot) {
      if (!value.isEmpty()) index.computeIfAbsent(value, unused -> new ArrayList<>()).add(lot);
    }

    private static void add(Map<Long, Lot> selected, Map<String, List<Lot>> index, String key) {
      for (var lot : index.getOrDefault(key, List.of())) selected.put(lot.id(), lot);
    }
  }

  public static Plan plan(
      List<Row> input,
      List<Lot> lots,
      Collection<LocalDate> auctionDates,
      Collection<String> registeredGenera,
      Collection<String> registeredVarieties,
      Supplier<Map<Long, String>> inheritedMemos,
      BiFunction<Long, LocalDate, Integer> writableQuantity,
      AuctionMatchingRules rules) {
    var genera = new HashSet<String>();
    for (var name : registeredGenera) {
      var normalized = comparisonKey(name);
      if (!normalized.isEmpty()) genera.add(normalized);
    }
    var dates = List.copyOf(new TreeSet<>(auctionDates));
    var dateIndex = new HashMap<LocalDate, Integer>();
    for (int index = 0; index < dates.size(); index++) dateIndex.put(dates.get(index), index);
    var firstRounds = new HashMap<Long, Integer>();
    var lotById = new LinkedHashMap<Long, Lot>();
    for (Lot lot : lots) {
      int index = Collections.binarySearch(dates, lot.shipmentDate());
      firstRounds.put(lot.id(), index >= 0 ? index + 1 : -index - 1);
      lotById.put(lot.id(), lot);
    }

    var searches = new LinkedHashMap<Long, SearchResult>();
    var printedVarieties = new HashMap<Long, String>();
    var evidence = new AuctionMatchEvidence(rules);
    var lotIndex = LotIndex.of(lots, evidence);
    var knownVarieties = new HashSet<>(lotIndex.varieties().keySet());
    registeredVarieties.stream().map(evidence::variety).forEach(knownVarieties::add);
    for (Row source : input.stream().sorted(SOURCE_ORDER).toList()) {
      printedVarieties.put(source.id(), evidence.printedVariety(source, genera, knownVarieties));
      var row =
          source.ocrNameCandidate() == null ? source : source.withItem(source.ocrNameCandidate());
      var genus = evidence.requiredGenus(source, genera);
      if (genus.isEmpty()) genus = evidence.requiredGenus(row, genera);
      var primary = search(row, genus, lotIndex, dateIndex, firstRounds);
      if (primary.candidates().isEmpty() && row != source) {
        var original = search(source, genus, lotIndex, dateIndex, firstRounds);
        if (!original.candidates().isEmpty()) primary = original;
      }
      searches.put(source.id(), primary);
    }

    inheritedMemos
        .get()
        .forEach(
            (id, memo) -> {
              var primary = searches.get(id);
              if (primary == null
                  || primary.row().memo() != null
                  || conflictsWithGrade(primary.row(), memo)) return;
              var row = primary.row().withInheritedMemo(memo);
              var inherited = search(row, primary.genus(), lotIndex, dateIndex, firstRounds);
              if (inherited.candidates().isEmpty() && !primary.candidates().isEmpty()) return;
              if (row.variety() != null
                  && !primary.candidates().isEmpty()
                  && !inherited.reading().names().equals(primary.reading().names())) return;
              searches.put(id, inherited);
            });

    var readings = new HashMap<Long, Reading>();
    var candidates = new HashMap<Long, List<Candidate>>();
    var decisions = new HashMap<Long, Decision>();
    var interpretations = new LinkedHashMap<Long, Row>();
    for (var result : searches.values()) {
      var row = result.row();
      readings.put(row.id(), result.reading());
      candidates.put(row.id(), result.candidates());
      interpretations.put(row.id(), row);
      if (!row.eligible()) decisions.put(row.id(), pending(Reason.REVIEW_REQUIRED));
      else if (result.candidates().isEmpty())
        decisions.put(row.id(), pending(Reason.NO_CANDIDATES));
    }
    var rows = List.copyOf(interpretations.values());
    matchSales(rows, readings, candidates, lotById, writableQuantity, decisions, evidence);
    matchFailures(rows, candidates, lotById, writableQuantity, decisions);
    var automaticReviews = new HashMap<Long, List<AutomaticReviewReason>>();
    var earlierReviews = new HashMap<Long, LocalDate>();
    for (var row : rows) {
      var chosen = decisions.get(row.id()).allocations().keySet();
      if (chosen.isEmpty()) continue;
      var reasons = new ArrayList<AutomaticReviewReason>();
      if (candidates.get(row.id()).stream()
          .anyMatch(
              option ->
                  chosen.contains(option.lotId())
                      && option.strength() == 2
                      && !option.gradeMatches()))
        reasons.add(AutomaticReviewReason.WEAK_VARIETY_AND_GRADE);
      var printed = printedVarieties.get(row.id());
      if (!printed.isEmpty()
          && readings.get(row.id()).memoNamed()
          && chosen.stream()
              .anyMatch(id -> !printed.equals(evidence.variety(lotById.get(id).variety()))))
        reasons.add(AutomaticReviewReason.MEMO_CONFLICTS_WITH_PRINTED_VARIETY);
      if (row.inheritedMemo()) reasons.add(AutomaticReviewReason.INHERITED_MEMO);
      if (chosen.size() > 1) reasons.add(AutomaticReviewReason.MULTIPLE_LOTS);
      // A committed later attempt would make an earlier review impossible to confirm.
      if (chosen.stream()
          .anyMatch(
              id -> earlierReviews.containsKey(id) && earlierReviews.get(id).isBefore(row.date())))
        reasons.add(AutomaticReviewReason.EARLIER_RESULT_REQUIRES_REVIEW);
      if (reasons.isEmpty()) continue;
      automaticReviews.put(row.id(), List.copyOf(reasons));
      chosen.forEach(id -> earlierReviews.putIfAbsent(id, row.date()));
    }
    return new Plan(
        Map.copyOf(candidates),
        Map.copyOf(decisions),
        Map.copyOf(interpretations),
        Map.copyOf(automaticReviews));
  }

  private static boolean conflictsWithGrade(Row row, String inheritedMemo) {
    var memoGrade = grade(inheritedMemo);
    if (memoGrade == null || memoGrade.label() != null) return false;
    var printed = grade(row.grade());
    var quality = grade(row.quality());
    return memoGrade.comparable(printed) && !memoGrade.matches(printed)
        || memoGrade.comparable(quality) && !memoGrade.matches(quality);
  }

  private record SearchResult(Row row, String genus, Reading reading, List<Candidate> candidates) {}

  private static SearchResult search(
      Row row,
      String genus,
      LotIndex lots,
      Map<LocalDate, Integer> dates,
      Map<Long, Integer> firstRounds) {
    var reading = lots.evidence().read(row, genus);
    var result =
        candidates(
            row,
            reading,
            genus,
            lots.candidates(row, reading, genus),
            dates,
            firstRounds,
            lots.evidence());
    if (result.isEmpty() && !reading.memoNamed() && row.memo() != null) {
      var memo = lots.evidence().readMemoFallback(row, genus, lots.varieties().keySet());
      if (memo.memoNamed()) {
        var fallback =
            candidates(
                row,
                memo,
                genus,
                lots.candidates(row, memo, genus),
                dates,
                firstRounds,
                lots.evidence());
        if (!fallback.isEmpty()) return new SearchResult(row, genus, memo, fallback);
      }
    }
    return new SearchResult(row, genus, reading, result);
  }

  private static Decision pending(Reason reason) {
    return new Decision(Map.of(), reason);
  }

  private static List<Candidate> candidates(
      Row row,
      Reading reading,
      String genus,
      List<Lot> lots,
      Map<LocalDate, Integer> dates,
      Map<Long, Integer> firstRounds,
      AuctionMatchEvidence evidence) {
    if (row.dispatch() != null && row.dispatch().isAfter(row.date())) return List.of();
    var result = new ArrayList<Candidate>();
    int maxRounds = evidence.maxRounds(row.venue());
    for (Lot lot : lots) {
      long auctionGap = ChronoUnit.DAYS.between(lot.shipmentDate(), row.date());
      if (auctionGap < 1 || auctionGap > MAX_SHIPMENT_AGE_DAYS) continue;
      int round = dates.getOrDefault(row.date(), -1) - firstRounds.get(lot.id()) + 1;
      if (round < 1 || round > maxRounds) continue;
      LocalDate dispatch = row.dispatch() == null ? row.date() : row.dispatch();
      long gap = ChronoUnit.DAYS.between(lot.shipmentDate(), dispatch);
      if (gap < 0) continue;
      var grade = grade(lot.grade());
      boolean gradeMatches = reading.grade() != null && reading.grade().matches(grade);
      boolean incompatible =
          reading.grade() != null && reading.grade().comparable(grade) && !gradeMatches;
      if (incompatible) continue;
      String variety = evidence.variety(lot.variety());
      String family = family(lot.family());
      boolean sameFamily =
          !genus.isEmpty() || !reading.family().isEmpty() && reading.family().equals(family);
      boolean named =
          reading.names().contains(variety)
              || sameFamily
                  && reading.names().contains("혼합")
                  && "혼합".equals(comparisonKey(lot.grade()))
              || comparisonKey(row.item()).equals(comparisonKey(lot.family()))
                  && reading.names().contains(evidence.variety(lot.family()));
      boolean purpleAlias = reading.codePurple() && variety.equals("미니퍼플");
      if (purpleAlias
          && (!gradeMatches
              || !family.equals("카틀레야")
              || !reading.family().isEmpty() && !sameFamily)) named = false;
      boolean weakPurple = reading.weakPurple() && variety.equals("미니퍼플") && round <= 2;
      boolean oncidium =
          sameFamily
              && family.equals("온시디움")
              && variety.equals("알로하")
              && reading.printedGrade() != null
              && "대".equals(reading.printedGrade().unit())
              && reading.printedGrade().matches(grade)
              && (reading.broad() || reading.inherited());
      boolean broad = reading.broad() && !reading.mixed() && sameFamily;
      boolean weak = weakPurple || reading.mixed() && named || broad && !row.failed();
      if (reading.mixed()) named = false;
      if (!named && !weak && !oncidium && !(broad && gradeMatches)) continue;
      boolean general = named || oncidium || broad && gradeMatches && (gap <= 2 || round <= 2);
      if (!general && (!weak || row.failed())) continue;
      int strength =
          oncidium
              ? 0
              : named
                  ? reading.inherited() || purpleAlias || grade != null && !gradeMatches ? 1 : 0
                  : 2;
      result.add(new Candidate(lot.id(), round, auctionGap, strength, gradeMatches, !general));
    }
    return result.stream().sorted(PRIORITY.thenComparingLong(Candidate::lotId)).toList();
  }

  private static List<Group> groups(
      List<Row> rows,
      Map<Long, Reading> readings,
      Map<Long, List<Candidate>> candidates,
      Map<Long, Decision> decisions,
      AuctionMatchEvidence evidence) {
    var groups = new ArrayList<Group>();
    var batch = new ArrayList<Row>();
    for (Row row : rows) {
      if (row.failed() || decisions.containsKey(row.id())) continue;
      if (!batch.isEmpty() && !adjacent(batch.getLast(), row, readings)) {
        groups.add(group(batch, candidates));
        batch = new ArrayList<>();
      }
      batch.add(row);
    }
    if (!batch.isEmpty()) groups.add(group(batch, candidates));
    for (int index = 0; index < groups.size(); index++) {
      var first = groups.get(index);
      var a = first.rows().getFirst();
      if (!"음성".equals(a.venue())
          || a.memo() != null
          || !readings.get(a.id()).named()
          || !evidence.isKnownVariety(a.item())) continue;
      for (int next = index + 1; next < groups.size(); next++) {
        var second = groups.get(next);
        var b = second.rows().getFirst();
        if (!sameSource(a, b)) break;
        if (b.memo() != null
            || !comparisonKey(a.item()).equals(comparisonKey(b.item()))
            || !gradeKey(a.grade()).equals(gradeKey(b.grade()))
            || !gradeKey(a.quality()).equals(gradeKey(b.quality()))
            || prefix(a.number()).isEmpty()
            || !prefix(a.number()).equals(prefix(b.number()))
            || !Objects.equals(a.dispatch(), b.dispatch())) continue;
        var combined = new ArrayList<>(first.rows());
        combined.addAll(second.rows());
        var merged = group(combined, candidates);
        if (merged.ids().isEmpty()) continue;
        first = merged;
        groups.set(index, merged);
        groups.remove(next--);
      }
    }
    return groups;
  }

  private static Group group(List<Row> rows, Map<Long, List<Candidate>> candidates) {
    var ids = new TreeSet<Long>();
    for (var candidate : candidates.get(rows.getFirst().id())) ids.add(candidate.lotId());
    for (Row row : rows.subList(1, rows.size())) {
      var allowed = new HashSet<Long>();
      for (var candidate : candidates.get(row.id())) allowed.add(candidate.lotId());
      ids.retainAll(allowed);
    }
    return new Group(
        List.copyOf(rows), List.copyOf(ids), rows.stream().mapToLong(Row::quantity).sum());
  }

  private static void matchSales(
      List<Row> rows,
      Map<Long, Reading> readings,
      Map<Long, List<Candidate>> candidates,
      Map<Long, Lot> lots,
      BiFunction<Long, LocalDate, Integer> writableQuantity,
      Map<Long, Decision> decisions,
      AuctionMatchEvidence evidence) {
    var sold = new HashMap<Long, Integer>();
    var claims = new HashMap<Long, Integer>();
    for (var row : rows) {
      if (decisions.containsKey(row.id())) continue;
      for (var candidate : candidates.get(row.id())) {
        if (!candidate.extended()) claims.merge(candidate.lotId(), 1, Integer::sum);
      }
    }
    var rowOrder =
        Comparator.comparingInt((Row row) -> evidenceRank(row, candidates))
            .thenComparing(SOURCE_ORDER);
    var groupOrder =
        Comparator.comparing(
            (Group group) -> group.rows().stream().max(rowOrder).orElseThrow(), rowOrder);
    var saleGroups = groups(rows, readings, candidates, decisions, evidence);
    var byDate = new TreeMap<LocalDate, List<Group>>();
    for (var group : saleGroups)
      byDate
          .computeIfAbsent(group.rows().getFirst().date(), ignored -> new ArrayList<>())
          .add(group);

    var reserved = new HashMap<Long, Integer>();
    var forced =
        reserveConstrainedGroups(
            saleGroups, readings, candidates, lots, writableQuantity, reserved);
    var heldLots = new HashSet<Long>();
    for (var entry : byDate.entrySet()) {
      var date = entry.getKey();
      LongToIntFunction available =
          id ->
              Math.max(
                  0,
                  saleCapacity(lots.get(id), date, writableQuantity)
                      - sold.getOrDefault(id, 0)
                      - reserved.getOrDefault(id, 0));
      var groupsForDay = entry.getValue();
      var dayGroups =
          priceEvidence(
              groupsForDay.stream().filter(group -> !forced.containsKey(group.key())).toList(),
              lots,
              readings,
              available);
      var heldToday = new HashSet<Long>();
      for (var group : dayGroups.stream().sorted(groupOrder).toList()) {
        if (group.rows().size() > 1) {
          var best = groupCandidate(group, candidates, available);
          if (best != null && !heldLots.contains(best)) {
            assignGroup(group, best, candidates, decisions, sold, claims);
            continue;
          }
        }

        for (var row : group.rows().stream().sorted(rowOrder).toList()) {
          var choices = candidates.get(row.id());
          if (group.rows().size() == 1 && group.ids().size() == 1 && choices.size() > 1)
            choices =
                choices.stream()
                    .filter(candidate -> candidate.lotId() == group.ids().getFirst())
                    .toList();
          var decision =
              choose(row, choices, available, claims, SALE_PRIORITY, Reason.COMMON_FEASIBLE_BATCH);
          if (decision.allocations().keySet().stream().anyMatch(heldLots::contains))
            decision = pending(Reason.MULTIPLE_ALLOCATIONS);
          if (decision.reason() == Reason.MULTIPLE_ALLOCATIONS) {
            for (var option : choices) {
              int waiting =
                  available.applyAsInt(option.lotId()) + reserved.getOrDefault(option.lotId(), 0);
              if (!option.extended() && waiting >= row.quantity()) heldToday.add(option.lotId());
            }
          }
          decisions.put(row.id(), decision);
          if (!decision.allocations().isEmpty()) releaseClaim(row, candidates, claims);
          decision
              .allocations()
              .forEach((id, quantity) -> sold.merge(id, quantity, Math::addExact));
        }
      }
      heldLots.addAll(heldToday);
      for (var group : groupsForDay) {
        var lot = forced.get(group.key());
        if (lot == null) continue;
        if (heldLots.contains(lot)) {
          for (var row : group.rows())
            decisions.put(row.id(), pending(Reason.MULTIPLE_ALLOCATIONS));
        } else {
          reserved.merge(lot, -Math.toIntExact(group.quantity()), Math::addExact);
          assignGroup(group, lot, candidates, decisions, sold, claims);
        }
      }
    }
  }

  private static int saleCapacity(
      Lot lot, LocalDate date, BiFunction<Long, LocalDate, Integer> writableQuantity) {
    return Math.min(
        lot.available() - lot.failed().getOrDefault(date, 0),
        writableQuantity.apply(lot.id(), date));
  }

  private static Map<Long, Long> reserveConstrainedGroups(
      List<Group> groups,
      Map<Long, Reading> readings,
      Map<Long, List<Candidate>> candidates,
      Map<Long, Lot> lots,
      BiFunction<Long, LocalDate, Integer> writableQuantity,
      Map<Long, Integer> reserved) {
    var firstClaim = new HashMap<Long, LocalDate>();
    for (var group : groups) {
      for (var row : group.rows()) {
        for (var candidate : candidates.get(row.id())) {
          if (!candidate.extended()
              && saleCapacity(lots.get(candidate.lotId()), row.date(), writableQuantity)
                  >= row.quantity()) firstClaim.putIfAbsent(candidate.lotId(), row.date());
        }
      }
    }

    var forced = new HashMap<Long, Long>();
    var competing =
        groups.stream().filter(group -> group.rows().size() > 1 && group.ids().size() > 1).toList();
    var limit = new HashMap<Long, Integer>();
    boolean changed;
    do {
      var byLot = new HashMap<Long, List<Group>>();
      for (var group : competing) {
        if (forced.containsKey(group.key())) continue;
        var date = group.rows().getFirst().date();
        var eligible =
            group.ids().stream()
                .filter(
                    id ->
                        saleCapacity(lots.get(id), date, writableQuantity)
                                - reserved.getOrDefault(id, 0)
                            >= group.quantity())
                .limit(2)
                .toList();
        if (eligible.size() != 1) continue;
        long lot = eligible.getFirst();
        if (!firstClaim.getOrDefault(lot, date).isBefore(date)
            || group.rows().stream()
                .anyMatch(
                    row ->
                        candidates.get(row.id()).stream()
                            .noneMatch(
                                candidate ->
                                    candidate.lotId() == lot
                                        && (!candidate.extended()
                                            || readings.get(row.id()).weakPurple())))) continue;
        byLot.computeIfAbsent(lot, ignored -> new ArrayList<>()).add(group);
      }
      changed = false;
      for (var entry : byLot.entrySet()) {
        long lot = entry.getKey();
        var claims = entry.getValue();
        long quantity = claims.stream().mapToLong(Group::quantity).sum();
        int capacity =
            claims.stream()
                .mapToInt(
                    group ->
                        saleCapacity(
                            lots.get(lot), group.rows().getFirst().date(), writableQuantity))
                .min()
                .orElseThrow();
        capacity = Math.min(capacity, limit.getOrDefault(lot, capacity));
        if (quantity > capacity - reserved.getOrDefault(lot, 0)) continue;
        for (var group : claims) forced.put(group.key(), lot);
        reserved.merge(lot, Math.toIntExact(quantity), Math::addExact);
        limit.put(lot, capacity);
        changed = true;
      }
    } while (changed);
    return forced;
  }

  private static void assignGroup(
      Group group,
      long lot,
      Map<Long, List<Candidate>> candidates,
      Map<Long, Decision> decisions,
      Map<Long, Integer> sold,
      Map<Long, Integer> claims) {
    for (var row : group.rows()) {
      decisions.put(
          row.id(), new Decision(Map.of(lot, row.quantity()), Reason.COMMON_FEASIBLE_BATCH));
      sold.merge(lot, row.quantity(), Math::addExact);
      releaseClaim(row, candidates, claims);
    }
  }

  private static Long groupCandidate(
      Group group, Map<Long, List<Candidate>> candidates, LongToIntFunction available) {
    var ranking = new HashMap<Long, Candidate>();
    for (Row row : group.rows()) {
      for (var candidate : candidates.get(row.id()))
        ranking.merge(
            candidate.lotId(), candidate, (a, b) -> SALE_PRIORITY.compare(a, b) >= 0 ? a : b);
    }
    Comparator<Candidate> rank =
        SALE_PRIORITY.thenComparing(
            candidate -> available.applyAsInt(candidate.lotId()) != group.quantity());
    var eligible =
        group.ids().stream()
            .map(ranking::get)
            .filter(candidate -> available.applyAsInt(candidate.lotId()) >= group.quantity())
            .sorted(rank)
            .toList();
    return uniqueFirst(eligible, rank) ? eligible.getFirst().lotId() : null;
  }

  private static int evidenceRank(Row row, Map<Long, List<Candidate>> candidates) {
    return candidates.get(row.id()).stream()
        .mapToInt(candidate -> candidate.strength() + (candidate.extended() ? 3 : 0))
        .min()
        .orElseThrow();
  }

  private static boolean uniqueFirst(List<Candidate> candidates, Comparator<Candidate> rank) {
    return !candidates.isEmpty()
        && (candidates.size() == 1 || rank.compare(candidates.getFirst(), candidates.get(1)) < 0);
  }

  private static void releaseClaim(
      Row row, Map<Long, List<Candidate>> candidates, Map<Long, Integer> claims) {
    for (var candidate : candidates.get(row.id())) {
      if (!candidate.extended())
        claims.computeIfPresent(candidate.lotId(), (id, count) -> count - 1);
    }
  }

  private static Decision choose(
      Row row,
      List<Candidate> candidates,
      LongToIntFunction capacity,
      Map<Long, Integer> claims,
      Comparator<Candidate> rank,
      Reason linked) {
    var eligible =
        candidates.stream()
            .filter(candidate -> capacity.applyAsInt(candidate.lotId()) >= row.quantity())
            .sorted(rank)
            .toList();
    if (uniqueFirst(eligible, rank))
      return new Decision(Map.of(eligible.getFirst().lotId(), row.quantity()), linked);
    if (!eligible.isEmpty()) return pending(Reason.MULTIPLE_ALLOCATIONS);

    var available = new TreeMap<Long, Integer>();
    for (var candidate : candidates) {
      int quantity = capacity.applyAsInt(candidate.lotId());
      if (!candidate.extended() && quantity > 0) available.put(candidate.lotId(), quantity);
    }
    if (available.size() >= 2
        && available.size() <= 50
        && available.values().stream().mapToLong(Integer::longValue).sum() == row.quantity()
        && available.keySet().stream().allMatch(id -> claims.getOrDefault(id, 0) == 1))
      return new Decision(Map.copyOf(available), Reason.UNIQUE_SPLIT);
    return pending(Reason.INSUFFICIENT_QUANTITY);
  }

  private static boolean adjacent(Row previous, Row row, Map<Long, Reading> readings) {
    if (!"음성".equals(row.venue())
        || !sameSource(previous, row)
        || previous.line() + 1 != row.line()) return false;
    var last = suffixNumber(previous.number());
    var next = suffixNumber(row.number());
    return last != null
        && next != null
        && last + 10 == next
        && prefix(previous.number()).equals(prefix(row.number()))
        && comparisonKey(previous.item()).equals(comparisonKey(row.item()))
        && gradeKey(previous.grade()).equals(gradeKey(row.grade()))
        && gradeKey(previous.quality()).equals(gradeKey(row.quality()))
        && readings.get(previous.id()).names().equals(readings.get(row.id()).names())
        && Objects.equals(previous.dispatch(), row.dispatch())
        && gradeKey(previous.memo()).equals(gradeKey(row.memo()))
        && (row.memo() == null || row.inheritedMemo());
  }

  private static boolean sameSource(Row first, Row second) {
    return first.venue().equals(second.venue())
        && first.date().equals(second.date())
        && first.document().equals(second.document())
        && first.section().equals(second.section());
  }

  private static List<Group> priceEvidence(
      List<Group> groups,
      Map<Long, Lot> lots,
      Map<Long, Reading> readings,
      LongToIntFunction available) {
    // Older shipments stay eligible for greedy fallback. Compare prices among the nearest
    // common pair that could each receive the group at the start of the auction day.
    var priceGroups =
        groups.stream()
            .map(
                group -> {
                  var eligible =
                      group.ids().stream()
                          .filter(id -> available.applyAsInt(id) >= group.quantity())
                          .toList();
                  var nearest =
                      eligible.stream()
                          .map(id -> lots.get(id).shipmentDate())
                          .max(LocalDate::compareTo);
                  var ids =
                      eligible.stream()
                          .filter(id -> nearest.orElseThrow().equals(lots.get(id).shipmentDate()))
                          .toList();
                  return new Group(group.rows(), ids, group.quantity());
                })
            .toList();
    var options = new HashMap<Long, Group>();
    var bySource = new HashMap<String, List<Group>>();
    for (var group : priceGroups)
      bySource
          .computeIfAbsent(group.rows().getFirst().document(), ignored -> new ArrayList<>())
          .add(group);
    for (Group low : priceGroups) {
      Row a = low.rows().getFirst();
      if (!"음성".equals(a.venue()) || !"특".equals(gradeKey(a.grade())) || low.ids().size() != 2)
        continue;
      var peers =
          bySource.get(a.document()).stream()
              .filter(
                  high -> {
                    Row b = high.rows().getFirst();
                    return "특상".equals(gradeKey(b.grade()))
                        && sameSource(a, b)
                        && !prefix(a.number()).isEmpty()
                        && prefix(a.number()).equals(prefix(b.number()))
                        && comparisonKey(a.item()).equals(comparisonKey(b.item()))
                        && gradeKey(a.memo()).equals(gradeKey(b.memo()))
                        && readings.get(a.id()).names().equals(readings.get(b.id()).names())
                        && low.ids().equals(high.ids());
                  })
              .toList();
      if (peers.size() != 1) continue;
      Group high = peers.getFirst();
      if (bySource.get(a.document()).stream()
              .filter(
                  other -> {
                    Row b = other.rows().getFirst();
                    return "특".equals(gradeKey(b.grade()))
                        && sameSource(a, b)
                        && prefix(a.number()).equals(prefix(b.number()))
                        && comparisonKey(a.item()).equals(comparisonKey(b.item()))
                        && gradeKey(a.memo()).equals(gradeKey(b.memo()))
                        && other.ids().equals(low.ids());
                  })
              .count()
          != 1) continue;
      if (low.rows().stream().anyMatch(row -> row.unitPrice() == null)
          || high.rows().stream().anyMatch(row -> row.unitPrice() == null)
          || low.rows().stream().mapToLong(Row::unitPrice).max().orElseThrow()
              >= high.rows().stream().mapToLong(Row::unitPrice).min().orElseThrow()) continue;
      long first = low.ids().getFirst();
      long second = low.ids().getLast();
      if (!lots.get(first).shipmentDate().equals(lots.get(second).shipmentDate())) continue;
      AuctionGrade left = grade(lots.get(first).grade());
      AuctionGrade right = grade(lots.get(second).grade());
      if (left == null
          || right == null
          || !(left.strictlyBelow(right) || right.strictlyBelow(left))) continue;
      long lower = left.strictlyBelow(right) ? first : second;
      long upper = lower == first ? second : first;
      options.put(low.key(), new Group(low.rows(), List.of(lower), low.quantity()));
      options.put(high.key(), new Group(high.rows(), List.of(upper), high.quantity()));
    }
    return groups.stream().map(group -> options.getOrDefault(group.key(), group)).toList();
  }

  private static void matchFailures(
      List<Row> rows,
      Map<Long, List<Candidate>> candidates,
      Map<Long, Lot> lots,
      BiFunction<Long, LocalDate, Integer> writableQuantity,
      Map<Long, Decision> decisions) {
    record LotDay(long lotId, LocalDate date) {}
    var failed = new HashMap<LotDay, Integer>();
    var sold = new HashMap<Long, TreeMap<LocalDate, Integer>>();
    for (var lot : lots.values()) sold.put(lot.id(), new TreeMap<>(lot.sold()));
    for (var row : rows) {
      if (row.failed()) continue;
      var decision = decisions.get(row.id());
      decision
          .allocations()
          .forEach((id, quantity) -> sold.get(id).merge(row.date(), quantity, Math::addExact));
    }
    var claims = new HashMap<LotDay, Integer>();
    for (var row : rows) {
      if (!row.failed() || decisions.containsKey(row.id())) continue;
      for (var candidate : candidates.get(row.id()))
        claims.merge(new LotDay(candidate.lotId(), row.date()), 1, Integer::sum);
    }
    for (var row : rows) {
      if (!row.failed() || decisions.containsKey(row.id())) continue;
      var available = new HashMap<Long, Integer>();
      var rowClaims = new HashMap<Long, Integer>();
      for (var candidate : candidates.get(row.id())) {
        long id = candidate.lotId();
        var lot = lots.get(id);
        var key = new LotDay(id, row.date());
        long previousSales =
            sold.get(id).headMap(row.date(), true).values().stream()
                .mapToLong(Integer::longValue)
                .sum();
        long remaining = lot.shipped() - previousSales - lot.failed().getOrDefault(row.date(), 0);
        // An already persisted later auction blocks writes. The application reports historical
        // review.
        long capacity = Math.min(remaining, writableQuantity.apply(id, row.date()));
        available.put(id, (int) Math.max(0, capacity - failed.getOrDefault(key, 0)));
        rowClaims.put(id, claims.get(key));
      }
      var rank =
          PRIORITY.thenComparing(candidate -> available.get(candidate.lotId()) != row.quantity());
      var decision =
          choose(
              row,
              candidates.get(row.id()),
              available::get,
              rowClaims,
              rank,
              Reason.UNIQUE_FAILED_CANDIDATE);
      decisions.put(row.id(), decision);
      if (!decision.allocations().isEmpty()) {
        for (var candidate : candidates.get(row.id()))
          claims.computeIfPresent(
              new LotDay(candidate.lotId(), row.date()), (key, count) -> count - 1);
      }
      decision
          .allocations()
          .forEach(
              (id, quantity) -> failed.merge(new LotDay(id, row.date()), quantity, Math::addExact));
    }
  }
}
