package com.greenhouse.backend.sales.auction.domain.matching;

import static com.greenhouse.backend.sales.auction.domain.matching.AuctionMatchEvidence.*;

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
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.stream.Stream;

/**
 * Computes suggestions from a snapshot. The application confirms them against the current ledger.
 */
public final class AuctionLotMatcher {
  public static final int MAX_SHIPMENT_AGE_DAYS = 30;
  public static final int AUCTION_ROUNDS = 6;
  private static final int SEARCH_LIMIT = 20_000;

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
      boolean eligible) {}

  public enum Reason {
    UNIQUE_EXACT_FILL,
    UNIQUE_SPLIT,
    COMMON_OPTIMAL_BATCH,
    COMMON_FEASIBLE_BATCH,
    UNIQUE_FAILED_CANDIDATE,
    NO_CANDIDATES,
    INSUFFICIENT_QUANTITY,
    MULTIPLE_ALLOCATIONS,
    QUANTITY_CONFLICT,
    SEARCH_LIMIT,
    HISTORICAL_REVIEW,
    REVIEW_REQUIRED
  }

  public record Candidate(
      long lotId, int round, long gap, int strength, boolean gradeMatches, boolean extended) {}

  public record Decision(Long lotId, Reason reason) {}

  public record Plan(
      Map<Long, List<Candidate>> candidates,
      Map<Long, Decision> decisions,
      Map<Long, String> correctedNames) {}

  private static final Comparator<Row> SOURCE_ORDER =
      Comparator.comparing(Row::date)
          .thenComparing(Row::document)
          .thenComparing(Row::section)
          .thenComparingInt(Row::line)
          .thenComparingLong(Row::id);
  private static final Comparator<Candidate> PRIORITY =
      Comparator.comparingLong(Candidate::gap).thenComparingInt(Candidate::strength);

  private record Group(List<Row> rows, List<Long> ids, long quantity, boolean named) {
    long key() {
      return rows.getFirst().id();
    }
  }

  public static Plan plan(List<Row> input, List<Lot> lots, Collection<LocalDate> auctionDates) {
    var rows = input.stream().sorted(SOURCE_ORDER).toList();
    var dates = List.copyOf(new TreeSet<>(auctionDates));
    var dateIndex = new HashMap<LocalDate, Integer>();
    for (int index = 0; index < dates.size(); index++) dateIndex.put(dates.get(index), index);
    var firstRounds = new HashMap<Long, Integer>();
    for (Lot lot : lots) {
      int index = Collections.binarySearch(dates, lot.shipmentDate());
      firstRounds.put(lot.id(), index >= 0 ? index + 1 : -index - 1);
    }
    var lotById = new LinkedHashMap<Long, Lot>();
    var capacity = new HashMap<Long, Integer>();
    for (Lot lot : lots.stream().sorted(Comparator.comparingLong(Lot::id)).toList()) {
      lotById.put(lot.id(), lot);
      capacity.put(lot.id(), lot.available());
    }

    var readings = new HashMap<Long, Reading>();
    var candidates = new HashMap<Long, List<Candidate>>();
    var decisions = new HashMap<Long, Decision>();
    var correctedNames = new HashMap<Long, String>();
    for (Row row : rows) {
      var reading = read(row);
      var available = candidates(row, reading, lots, dateIndex, firstRounds);
      if (available.isEmpty() && row.ocrNameCandidate() != null) {
        var corrected =
            new Row(
                row.id(),
                row.venue(),
                row.date(),
                row.dispatch(),
                row.number(),
                row.document(),
                row.section(),
                row.line(),
                row.ocrNameCandidate(),
                row.variety(),
                row.grade(),
                row.quality(),
                row.memo(),
                row.inheritedMemo(),
                null,
                row.quantity(),
                row.unitPrice(),
                row.failed(),
                row.eligible());
        var amended = read(corrected);
        var correctedCandidates = candidates(corrected, amended, lots, dateIndex, firstRounds);
        if (!correctedCandidates.isEmpty()) {
          reading = amended;
          available = correctedCandidates;
          correctedNames.put(row.id(), row.ocrNameCandidate());
        }
      }
      readings.put(row.id(), reading);
      candidates.put(row.id(), available);
      if (!row.eligible()) decisions.put(row.id(), new Decision(null, Reason.REVIEW_REQUIRED));
      else if (available.isEmpty())
        decisions.put(row.id(), new Decision(null, Reason.NO_CANDIDATES));
    }

    fillUniqueLots(rows, candidates, capacity, decisions);
    var batches = batches(rows, readings, candidates);
    var exact = pendingGroups(batches, readings, candidates, decisions, capacity, lotById, false);
    for (var scope : components(exact)) {
      var lotIds = lotIds(scope);
      boolean tooLarge =
          lotIds.size() > 16
              || lotIds.stream()
                  .anyMatch(
                      id -> scope.stream().filter(group -> group.ids().contains(id)).count() > 20);
      if (tooLarge) {
        defer(scope, decisions, Reason.SEARCH_LIMIT);
        continue;
      }
      var result = new Search(scope, capacity, lotById, true).run();
      if (result.limited) {
        defer(scope, decisions, Reason.SEARCH_LIMIT);
        continue;
      }
      applyCommon(scope, result.common, capacity, decisions, Reason.COMMON_OPTIMAL_BATCH);
    }

    var remaining =
        pendingGroups(batches, readings, candidates, decisions, capacity, lotById, true);
    remaining = priceEvidence(remaining, lotById, readings);
    for (var scope : components(remaining)) {
      if (scope.size() > 40) {
        defer(scope, decisions, Reason.SEARCH_LIMIT);
        continue;
      }
      var result = new Search(scope, capacity, lotById, false).run();
      if (result.limited) {
        defer(scope, decisions, Reason.SEARCH_LIMIT);
      } else if (result.best < 0) {
        var named = scope.stream().filter(Group::named).toList();
        var fallback = new Search(named, capacity, lotById, false).run();
        if (!fallback.limited)
          applyCommon(named, fallback.common, capacity, decisions, Reason.COMMON_FEASIBLE_BATCH);
        defer(scope, decisions, fallback.limited ? Reason.SEARCH_LIMIT : Reason.QUANTITY_CONFLICT);
      } else {
        applyCommon(scope, result.common, capacity, decisions, Reason.COMMON_FEASIBLE_BATCH);
        defer(scope, decisions, Reason.MULTIPLE_ALLOCATIONS);
      }
    }
    matchFailures(rows, candidates, lotById, decisions);
    for (Row row : rows)
      decisions.putIfAbsent(row.id(), new Decision(null, Reason.INSUFFICIENT_QUANTITY));
    return new Plan(Map.copyOf(candidates), Map.copyOf(decisions), Map.copyOf(correctedNames));
  }

  private static List<Candidate> candidates(
      Row row,
      Reading reading,
      List<Lot> lots,
      Map<LocalDate, Integer> dates,
      Map<Long, Integer> firstRounds) {
    if (row.dispatch() != null && row.dispatch().isAfter(row.date())) return List.of();
    var result = new ArrayList<Candidate>();
    for (Lot lot : lots) {
      long auctionGap = ChronoUnit.DAYS.between(lot.shipmentDate(), row.date());
      if (auctionGap < 1 || auctionGap > MAX_SHIPMENT_AGE_DAYS) continue;
      int round = dates.getOrDefault(row.date(), -1) - firstRounds.get(lot.id()) + 1;
      if (round < 1 || round > AUCTION_ROUNDS) continue;
      LocalDate dispatch = row.dispatch() == null ? row.date() : row.dispatch();
      long gap = ChronoUnit.DAYS.between(lot.shipmentDate(), dispatch);
      if (gap < 0) continue;
      var grade = grade(lot.grade());
      boolean gradeMatches = reading.grade() != null && reading.grade().matches(grade);
      boolean incompatible =
          reading.grade() != null && reading.grade().comparable(grade) && !gradeMatches;
      if (incompatible) continue;
      String variety = variety(lot.variety());
      String family = family(lot.family());
      boolean sameFamily = !reading.family().isEmpty() && reading.family().equals(family);
      boolean named =
          reading.names().contains(variety)
              || sameFamily && reading.names().contains("혼합") && "혼합".equals(key(lot.grade()))
              || key(row.item()).equals(key(lot.family()))
                  && reading.names().contains(variety(lot.family()));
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
      boolean weak =
          weakPurple
              || reading.mixed() && named && sameFamily
              || broad
                  && (!row.failed())
                  && (gradeMatches || reading.grade() == null || !incompatible);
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

  private static void fillUniqueLots(
      List<Row> rows,
      Map<Long, List<Candidate>> candidates,
      Map<Long, Integer> capacity,
      Map<Long, Decision> decisions) {
    boolean changed;
    do {
      changed = false;
      var eligible = new TreeMap<Long, List<Row>>();
      for (Row row : rows) {
        if (row.failed() || !row.eligible() || decisions.containsKey(row.id())) continue;
        var ranked =
            candidates.get(row.id()).stream()
                .filter(candidate -> !candidate.extended())
                .filter(candidate -> capacity.get(candidate.lotId()) >= row.quantity())
                .toList();
        if (ranked.isEmpty()) continue;
        var top =
            ranked.stream()
                .filter(candidate -> PRIORITY.compare(candidate, ranked.getFirst()) == 0)
                .toList();
        if (top.size() == 1)
          eligible.computeIfAbsent(top.getFirst().lotId(), unused -> new ArrayList<>()).add(row);
      }
      for (var entry : eligible.entrySet()) {
        long id = entry.getKey();
        var subset = uniqueSubset(entry.getValue(), capacity.get(id));
        for (Row row : subset) {
          assign(row, id, Reason.UNIQUE_EXACT_FILL, capacity, decisions);
          changed = true;
        }
      }
    } while (changed);
  }

  private record Subset(List<Row> rows, boolean ambiguous) {}

  private static List<Row> uniqueSubset(List<Row> rows, int target) {
    if (target <= 0) return List.of();
    var sums = new TreeMap<Integer, Subset>();
    sums.put(0, new Subset(List.of(), false));
    int work = 0;
    for (Row row : rows) {
      for (var entry : new TreeMap<>(sums).entrySet()) {
        if (++work > SEARCH_LIMIT) return List.of();
        int total = entry.getKey();
        if (row.quantity() > target - total) continue;
        int next = total + row.quantity();
        var previous = entry.getValue();
        if (sums.containsKey(next) || previous.ambiguous()) {
          sums.put(next, new Subset(List.of(), true));
        } else {
          var selected = new ArrayList<>(previous.rows());
          selected.add(row);
          sums.put(next, new Subset(selected, false));
        }
      }
    }
    var chosen = sums.get(target);
    return chosen == null || chosen.ambiguous() ? List.of() : chosen.rows();
  }

  private static List<List<Row>> batches(
      List<Row> rows, Map<Long, Reading> readings, Map<Long, List<Candidate>> candidates) {
    var batches = new ArrayList<List<Row>>();
    for (Row row : rows) {
      if (row.failed()) continue;
      var current = batches.isEmpty() ? List.<Row>of() : batches.getLast();
      if (!current.isEmpty() && adjacent(current.getLast(), row, readings)) {
        current.add(row);
      } else {
        var next = new ArrayList<Row>();
        next.add(row);
        batches.add(next);
      }
    }
    // A repeated clear name and grade can cover two separated parts of the same numbered sale.
    for (int index = 0; index < batches.size(); index++) {
      var first = batches.get(index);
      Row a = first.getFirst();
      var evidence = readings.get(a.id());
      if (!"음성".equals(a.venue())
          || a.memo() != null
          || !evidence.named()
          || evidence.memoNamed()
          || !isKnownVariety(a.item())) continue;
      for (int next = index + 1; next < batches.size(); next++) {
        var second = batches.get(next);
        Row b = second.getFirst();
        if (!sameSource(a, b)) break;
        if (b.memo() == null
            && key(a.item()).equals(key(b.item()))
            && gradeKey(a.grade()).equals(gradeKey(b.grade()))
            && gradeKey(a.quality()).equals(gradeKey(b.quality()))
            && !prefix(a.number()).isEmpty()
            && prefix(a.number()).equals(prefix(b.number()))
            && Objects.equals(a.dispatch(), b.dispatch())
            && !intersection(
                    Stream.concat(first.stream(), second.stream()).toList(), candidates, true)
                .isEmpty()) {
          first.addAll(second);
          batches.remove(next--);
        }
      }
    }
    return batches;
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
        && key(previous.item()).equals(key(row.item()))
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

  private static List<Long> intersection(
      List<Row> rows, Map<Long, List<Candidate>> candidates, boolean extended) {
    Set<Long> intersection = null;
    for (Row row : rows) {
      var ids = new HashSet<Long>();
      for (Candidate candidate : candidates.get(row.id()))
        if (extended || !candidate.extended()) ids.add(candidate.lotId());
      if (intersection == null) intersection = ids;
      else intersection.retainAll(ids);
    }
    return intersection == null ? List.of() : intersection.stream().sorted().toList();
  }

  private static List<Group> pendingGroups(
      List<List<Row>> batches,
      Map<Long, Reading> readings,
      Map<Long, List<Candidate>> candidates,
      Map<Long, Decision> decisions,
      Map<Long, Integer> capacity,
      Map<Long, Lot> lots,
      boolean extended) {
    var result = new ArrayList<Group>();
    for (var batch : batches) {
      // Review-only rows cannot account for quantities used as evidence by another row.
      if (batch.stream()
          .anyMatch(
              row ->
                  !row.eligible()
                      || decisions.containsKey(row.id())
                          && decisions.get(row.id()).reason() != Reason.NO_CANDIDATES)) continue;
      long qty = batch.stream().mapToLong(Row::quantity).sum();
      var ids =
          intersection(batch, candidates, extended).stream()
              .filter(id -> capacity.get(id) >= qty)
              .toList();
      if (!extended && !ids.isEmpty()) {
        var nearest =
            ids.stream()
                .map(id -> lots.get(id).shipmentDate())
                .max(LocalDate::compareTo)
                .orElseThrow();
        ids = ids.stream().filter(id -> lots.get(id).shipmentDate().equals(nearest)).toList();
      }
      if (!ids.isEmpty())
        result.add(
            new Group(
                batch, ids, qty, batch.stream().allMatch(row -> readings.get(row.id()).named())));
    }
    return result;
  }

  private static Set<Long> lotIds(List<Group> groups) {
    var result = new TreeSet<Long>();
    for (Group group : groups) result.addAll(group.ids());
    return result;
  }

  private static List<List<Group>> components(List<Group> groups) {
    var byLot = new HashMap<Long, List<Group>>();
    for (Group group : groups)
      for (long id : group.ids()) byLot.computeIfAbsent(id, unused -> new ArrayList<>()).add(group);
    var seenGroups = new HashSet<Long>();
    var seenLots = new HashSet<Long>();
    var result = new ArrayList<List<Group>>();
    for (Group group : groups) {
      if (!seenGroups.add(group.key())) continue;
      var component = new ArrayList<Group>();
      component.add(group);
      for (int index = 0; index < component.size(); index++) {
        for (long id : component.get(index).ids()) {
          if (!seenLots.add(id)) continue;
          for (Group other : byLot.get(id)) if (seenGroups.add(other.key())) component.add(other);
        }
      }
      result.add(component);
    }
    return result;
  }

  private static List<Group> priceEvidence(
      List<Group> groups, Map<Long, Lot> lots, Map<Long, Reading> readings) {
    var options = new HashMap<Long, Group>();
    for (Group low : groups) {
      Row a = low.rows().getFirst();
      if (!"음성".equals(a.venue()) || !"특".equals(a.grade()) || low.ids().size() != 2) continue;
      var peers =
          groups.stream()
              .filter(
                  high -> {
                    Row b = high.rows().getFirst();
                    return "특상".equals(b.grade())
                        && sameSource(a, b)
                        && !prefix(a.number()).isEmpty()
                        && prefix(a.number()).equals(prefix(b.number()))
                        && key(a.item()).equals(key(b.item()))
                        && gradeKey(a.memo()).equals(gradeKey(b.memo()))
                        && readings.get(a.id()).names().equals(readings.get(b.id()).names())
                        && low.ids().equals(high.ids());
                  })
              .toList();
      if (peers.size() != 1) continue;
      Group high = peers.getFirst();
      if (groups.stream()
              .filter(
                  other -> {
                    Row b = other.rows().getFirst();
                    return "특".equals(b.grade())
                        && sameSource(a, b)
                        && prefix(a.number()).equals(prefix(b.number()))
                        && key(a.item()).equals(key(b.item()))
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
      options.put(low.key(), new Group(low.rows(), List.of(lower), low.quantity(), low.named()));
      options.put(
          high.key(), new Group(high.rows(), List.of(upper), high.quantity(), high.named()));
    }
    return groups.stream().map(group -> options.getOrDefault(group.key(), group)).toList();
  }

  private static void assign(
      Row row,
      long lot,
      Reason reason,
      Map<Long, Integer> capacity,
      Map<Long, Decision> decisions) {
    capacity.compute(lot, (id, remaining) -> remaining - row.quantity());
    decisions.put(row.id(), new Decision(lot, reason));
  }

  private static void applyCommon(
      List<Group> groups,
      Map<Long, Long> common,
      Map<Long, Integer> capacity,
      Map<Long, Decision> decisions,
      Reason reason) {
    for (Group group : groups) {
      Long lot = common.get(group.key());
      if (lot != null) for (Row row : group.rows()) assign(row, lot, reason, capacity, decisions);
    }
  }

  private static void defer(List<Group> groups, Map<Long, Decision> decisions, Reason reason) {
    for (Group group : groups)
      for (Row row : group.rows()) decisions.putIfAbsent(row.id(), new Decision(null, reason));
  }

  private static void matchFailures(
      List<Row> rows,
      Map<Long, List<Candidate>> candidates,
      Map<Long, Lot> lots,
      Map<Long, Decision> decisions) {
    record LotDay(long lotId, LocalDate date) {}
    var failed = new HashMap<LotDay, Long>();
    var sold = new HashMap<Long, TreeMap<LocalDate, Long>>();
    for (var lot : lots.values()) {
      lot.failed().forEach((date, count) -> failed.put(new LotDay(lot.id(), date), (long) count));
      var daily = new TreeMap<LocalDate, Long>();
      lot.sold().forEach((date, count) -> daily.put(date, (long) count));
      sold.put(lot.id(), daily);
    }
    for (Row row : rows) {
      var decision = decisions.get(row.id());
      if (!row.failed() && decision != null && decision.lotId() != null)
        sold.get(decision.lotId()).merge(row.date(), (long) row.quantity(), Long::sum);
    }
    for (Row row : rows) {
      if (!row.failed() || decisions.containsKey(row.id())) continue;
      var available = new HashMap<Long, Long>();
      for (Candidate candidate : candidates.get(row.id())) {
        long id = candidate.lotId();
        long earlier =
            sold.get(id).headMap(row.date(), false).values().stream()
                .mapToLong(Long::longValue)
                .sum();
        available.put(
            id,
            lots.get(id).shipped() - earlier - failed.getOrDefault(new LotDay(id, row.date()), 0L));
      }
      var rank =
          PRIORITY.thenComparing(candidate -> available.get(candidate.lotId()) != row.quantity());
      var ranked =
          candidates.get(row.id()).stream()
              .filter(candidate -> available.get(candidate.lotId()) >= row.quantity())
              .sorted(rank)
              .toList();
      if (ranked.isEmpty()) continue;
      var best = ranked.getFirst();
      if (ranked.size() > 1 && rank.compare(best, ranked.get(1)) == 0) {
        decisions.put(row.id(), new Decision(null, Reason.MULTIPLE_ALLOCATIONS));
      } else {
        failed.merge(new LotDay(best.lotId(), row.date()), (long) row.quantity(), Long::sum);
        decisions.put(row.id(), new Decision(best.lotId(), Reason.UNIQUE_FAILED_CANDIDATE));
      }
    }
  }

  private static final class Search {
    private final List<Group> groups;
    private final Map<Long, Integer> initial = new HashMap<>();
    private final Map<Long, Integer> free;
    private final Map<Long, Lot> lots;
    private final Map<Long, List<Long>> nearestFirst = new HashMap<>();
    private final boolean exact;
    private final Map<Long, Long> path = new HashMap<>();
    private final Map<Long, Long> common = new HashMap<>();
    private int calls;
    private int best = -1;
    private long shortest = Long.MAX_VALUE;
    private boolean limited;

    Search(List<Group> groups, Map<Long, Integer> capacity, Map<Long, Lot> lots, boolean exact) {
      this.groups =
          groups.stream()
              .sorted(
                  Comparator.comparingInt((Group group) -> group.ids().size())
                      .thenComparing(Comparator.comparingLong(Group::quantity).reversed())
                      .thenComparingLong(Group::key))
              .toList();
      this.exact = exact;
      this.lots = lots;
      for (var group : this.groups) {
        nearestFirst.put(
            group.key(),
            group.ids().stream()
                .sorted(Comparator.comparing((Long id) -> lots.get(id).shipmentDate()).reversed())
                .toList());
      }
      for (long id : lotIds(groups)) initial.put(id, capacity.get(id));
      this.free = new HashMap<>(initial);
    }

    Search run() {
      visit(0, 0);
      return this;
    }

    private void visit(int index, long distance) {
      if (!exact && distance > shortest) return;
      if (limited || ++calls > SEARCH_LIMIT) {
        limited = true;
        return;
      }
      if (index == groups.size()) {
        int score = 0;
        if (exact)
          for (var entry : free.entrySet()) {
            int remaining = entry.getValue();
            if (remaining == 0) score++;
            else if (remaining != initial.get(entry.getKey())) return;
          }
        if (score > best || !exact && score == best && distance < shortest) {
          best = score;
          shortest = distance;
          common.clear();
          common.putAll(path);
        } else if (score == best && (exact || distance == shortest)) {
          common.entrySet().removeIf(entry -> !entry.getValue().equals(path.get(entry.getKey())));
        }
        return;
      }
      var group = groups.get(index);
      for (long id : nearestFirst.get(group.key())) {
        int remaining = free.get(id);
        if (remaining < group.quantity()) continue;
        free.put(id, remaining - (int) group.quantity());
        path.put(group.key(), id);
        long gap =
            ChronoUnit.DAYS.between(lots.get(id).shipmentDate(), group.rows().getFirst().date());
        visit(index + 1, distance + group.quantity() * gap);
        path.remove(group.key());
        free.put(id, remaining);
        if (limited) return;
      }
      if (exact) visit(index + 1, distance);
    }
  }
}
