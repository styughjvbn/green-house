package com.greenhouse.backend.sales.auction.domain.matching;

import static com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher.Reason.*;
import static com.greenhouse.backend.sales.auction.domain.matching.AuctionMatchingRules.GradeField.*;
import static org.assertj.core.api.Assertions.assertThat;

import com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher.Lot;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher.Row;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class AuctionLotMatcherTest {

  private static final LocalDate SHIP = LocalDate.of(2026, 6, 21);
  private static final LocalDate FIRST = SHIP.plusDays(1);
  private static final LocalDate SECOND = SHIP.plusDays(10);

  @Test
  void fallsBackToShippedCultivarMemoOnlyWhenPrimaryCandidatesAreMissing() {
    var primary = lot(1, "인쇄품종", "2", 30);
    var memoLot = lot(2, "테스트품종", "2", 30);
    var result = row(1, FIRST, "244-40", 1, "인쇄품종", "2", "테스트 품종", 30, 5000);
    var dates = List.of(FIRST);
    assertThat(
            plan(List.of(result), List.of(primary, memoLot), dates)
                .decisions()
                .get(1L)
                .allocations()
                .keySet())
        .containsExactly(1L);
    assertThat(
            plan(List.of(result), List.of(memoLot), dates)
                .decisions()
                .get(1L)
                .allocations()
                .keySet())
        .containsExactly(2L);
    assertThat(plan(List.of(result), List.of(lot(2, "테스트품종", "3", 30)), dates).candidates().get(1L))
        .isEmpty();
  }

  @Test
  void usesCultivarMemoInAssortedOrchidsAndKeepsPrintedGradeGroupsSeparate() {
    var low = lot(1, "CA15", "2송이", 120);
    var high = lot(2, "CA15", "3송이~", 120);
    var rows =
        IntStream.rangeClosed(1, 8)
            .mapToObj(
                line ->
                    new Row(
                        line,
                        "음성",
                        FIRST,
                        null,
                        "244-" + (30 + line * 10),
                        "fax",
                        "2",
                        line,
                        "기타란",
                        null,
                        line <= 4 ? "특" : "특상",
                        null,
                        "CA15",
                        line != 1,
                        null,
                        30,
                        line <= 4 ? 4000L : 4500L,
                        false,
                        true))
            .toList();
    var plan = plan(rows, List.of(low, high), List.of(FIRST));
    for (var row : rows)
      assertThat(plan.decisions().get(row.id()).allocations().keySet())
          .containsExactly(row.line() <= 4 ? 1L : 2L);
    var blank = row(9, FIRST, "245-10", 9, "기타란", "특", null, 30, 4000);
    assertThat(plan(List.of(blank), List.of(low, high), List.of(FIRST)).candidates().get(9L))
        .isEmpty();
  }

  @Test
  void choosesCloserShipmentEvenWhenOlderLotWouldBeFilledExactly() {
    var auction = LocalDate.of(2026, 9, 25);
    var old = new Lot(1, auction.minusDays(15), "카틀레야", "미니퍼플", "2", 15, 15, Map.of(), Map.of());
    var recent = new Lot(2, auction.minusDays(5), "카틀레야", "미니퍼플", "2", 30, 30, Map.of(), Map.of());
    var sale = row(1, auction, "234-10", 1, "미니퍼플", "2송이", null, 15, 5000);
    var plan = plan(List.of(sale), List.of(old, recent), List.of(auction));
    assertThat(plan.decisions().get(1L).allocations().keySet()).containsExactly(2L);
  }

  @Test
  void includesDayThirtyAndExcludesDayThirtyOneAcrossCandidateTypes() {
    var auction = SHIP.plusDays(30);
    var inside = lot(1, "미니퍼플", "2", 15);
    var outside = new Lot(2, SHIP.minusDays(1), "카틀레야", "미니퍼플", "2", 15, 15, Map.of(), Map.of());
    var rows =
        List.of(
            row(1, auction, "234-10", 1, "미니퍼플", "2", null, 15, 5000),
            row(2, auction, "234-20", 2, "카틀레야", "2", null, 15, 5000),
            row(3, auction, "234-30", 3, "미니퍼플", "2", null, 15, 0));
    var plan = plan(rows, List.of(inside, outside), List.of(auction));
    for (var row : rows)
      assertThat(plan.candidates().get(row.id()))
          .extracting(AuctionLotMatcher.Candidate::lotId)
          .containsExactly(1L);
  }

  @Test
  void reservesAWholeLaterGroupBeforeDecidingAnEarlierTie() {
    var low = lot(1, "미니퍼플", "2송이", 60);
    var high = lot(2, "미니퍼플", "3송이~", 30);
    var first = row(1, FIRST, "233-10", 1, "미니퍼플", "특상", null, 30, 6500);
    var second = row(2, SECOND, "244-10", 1, "미니퍼플", "특상", null, 15, 4000);
    var third = row(3, SECOND, "244-20", 2, "미니퍼플", "특상", null, 15, 4000);
    var fourth = row(4, SECOND, "244-30", 3, "미니퍼플", "특상", null, 15, 4000);
    var rows = List.of(first, second, third, fourth);
    var dates = List.of(FIRST, SECOND);
    var initial = plan(rows, List.of(low), dates);
    assertThat(initial.decisions().get(1L).allocations().keySet()).containsExactly(1L);
    assertThat(initial.decisions().get(4L).reason()).isEqualTo(INSUFFICIENT_QUANTITY);
    var plan = plan(List.of(fourth, second, first, third), List.of(high, low), dates);
    assertThat(plan.decisions().get(1L).allocations()).containsExactlyEntriesOf(Map.of(2L, 30));
    assertThat(plan.decisions().get(2L).allocations().keySet()).containsExactly(1L);
    assertThat(plan.decisions().get(3L).allocations().keySet()).containsExactly(1L);
    assertThat(plan.decisions().get(4L).allocations().keySet()).containsExactly(1L);
    var reversedPrice =
        plan(
            List.of(
                row(1, FIRST, "233-10", 1, "미니퍼플", "특상", null, 30, 1000), second, third, fourth),
            List.of(low, high),
            dates);
    assertThat(reversedPrice.decisions()).isEqualTo(plan.decisions());
  }

  @Test
  void fitsEarlierGroupsAroundTheOnlyLotThatCanHoldTheLaterAuction() {
    var low = lot(1, "미니퍼플", "2송이", 135);
    var high = lot(2, "미니퍼플", "3송이~", 210);
    var middle = FIRST.plusDays(3);
    var rows =
        List.of(
            row(1, FIRST, "222-40", 1, "미니퍼플", "특", null, 60, 6500),
            row(2, FIRST, "222-50", 2, "미니퍼플", "특", null, 60, 6500),
            row(3, FIRST, "222-90", 3, "미니퍼플", "특상", null, 30, 7000),
            row(4, FIRST, "222-230", 5, "미니퍼플", "특상", null, 15, 6500),
            row(5, middle, "131-20", 1, "미니퍼플", "특상", null, 15, 6000),
            row(6, SECOND, "221-10", 1, "미니퍼플", "특상", null, 85, 4000),
            row(7, SECOND, "221-20", 2, "미니퍼플", "특상", null, 80, 4000));
    var dates = List.of(FIRST, middle, SECOND);
    var match = plan(rows, List.of(low, high), dates);
    assertThat(match.decisions().get(3L).allocations()).isEqualTo(Map.of(2L, 30));
    assertThat(match.decisions().get(4L).allocations()).isEqualTo(Map.of(2L, 15));
    assertThat(match.decisions().get(5L).allocations()).isEqualTo(Map.of(1L, 15));
    assertThat(match.decisions().get(6L).allocations()).isEqualTo(Map.of(2L, 85));
    assertThat(plan(rows.reversed(), List.of(high, low), dates).decisions())
        .isEqualTo(match.decisions());
  }

  @Test
  void holdsALaterSaleWhenItWouldPreemptAnUnresolvedEarlierClaim() {
    var low = lot(1, "미니퍼플", "2송이", 30);
    var high = lot(2, "미니퍼플", "3송이~", 30);
    var rows =
        List.of(
            row(1, FIRST, "233-10", 1, "미니퍼플", "특상", null, 30, 6500),
            row(2, SECOND, "244-10", 1, "미니퍼플", "2송이", null, 30, 4000));
    var plan = plan(rows, List.of(low, high), List.of(FIRST, SECOND));
    assertThat(plan.decisions().values())
        .allSatisfy(
            decision -> {
              assertThat(decision.reason()).isEqualTo(MULTIPLE_ALLOCATIONS);
              assertThat(decision.allocations()).isEmpty();
            });
  }

  @Test
  void tiedAllocationsRemainUnassignedAndNumericGradesIgnoreUnits() {
    var a = lot(1, "미니퍼플", "2-3대", 30);
    var b = lot(2, "미니퍼플", "외대", 30);
    var c = lot(3, "미니퍼플", "2송이", 30);
    var result = row(1, FIRST, "233-10", 1, "미니퍼플", "2대", null, 30, 5000);
    var plan = plan(List.of(result), List.of(a, b, c), List.of(FIRST));
    assertThat(plan.candidates().get(1L))
        .extracting(AuctionLotMatcher.Candidate::lotId)
        .containsExactly(1L, 3L);
    var ambiguous = plan(List.of(result), List.of(a, lot(4, "미니퍼플", "2대", 30)), List.of(FIRST));
    assertThat(ambiguous.decisions().get(1L).reason()).isEqualTo(MULTIPLE_ALLOCATIONS);
  }

  @Test
  void matchesOpenNumericMemoAndUsesMixedGradeAsVarietyEvidence() {
    var open = row(1, FIRST, "214-60", 1, "카틀레야", "특상", "3송이-", 15, 6500);
    var mixed = row(2, FIRST, "214-70", 2, "카틀레야(기타)", "혼합", null, 15, 4000);
    var plan =
        plan(
            List.of(open, mixed),
            List.of(lot(1, "CA15", "3~", 15), lot(2, "혼합", null, 15)),
            List.of(FIRST));
    assertThat(plan.decisions().get(1L).allocations().keySet()).containsExactly(1L);
    assertThat(plan.decisions().get(2L).allocations().keySet()).containsExactly(2L);
  }

  @Test
  void appliesMemoByPrintedRowAndDoesNotUseSameDayOrSeventhRound() {
    var mini = lot(1, "미니퍼플", "2송이", 30);
    var ca = lot(2, "CA15", "2송이", 30);
    var rows =
        List.of(
            row(1, FIRST, "241-50", 1, "미니퍼플", null, null, 30, 5000),
            row(2, FIRST, "241-60", 2, "미니퍼플", null, "CA15", 15, 5000),
            new Row(
                3, "음성", FIRST, null, "241-70", "fax", "1", 3, "미니퍼플", null, null, null, "CA15",
                true, null, 15, 5000L, false, true));
    var dates = IntStream.rangeClosed(0, 7).mapToObj(SHIP::plusDays).toList();
    var plan = plan(rows, List.of(mini, ca), dates);
    assertThat(plan.decisions().get(1L).allocations().keySet()).containsExactly(1L);
    assertThat(plan.decisions().get(2L).allocations().keySet()).containsExactly(2L);
    assertThat(plan.decisions().get(3L).allocations().keySet()).containsExactly(2L);
    for (var date : List.of(SHIP, SHIP.plusDays(7))) {
      assertThat(
              plan(
                      List.of(row(1, date, "243-10", 1, "미니퍼플", null, null, 30, 5000)),
                      List.of(mini),
                      dates)
                  .decisions()
                  .get(1L)
                  .reason())
          .isEqualTo(NO_CANDIDATES);
    }
  }

  @Test
  void comparesFailedQuantityAgainstHistoricalBalanceWithoutSellingIt() {
    var soldLater = new Lot(1, SHIP, "카틀레야", "단정학", null, 100, 0, Map.of(SECOND, 100), Map.of());
    var unsold = row(1, FIRST, "A0221-01", 1, "단정학", null, null, 40, 0);
    var plan = plan(List.of(unsold), List.of(soldLater), List.of(FIRST, SECOND));
    assertThat(plan.decisions().get(1L).reason()).isEqualTo(UNIQUE_FAILED_CANDIDATE);
    assertThat(plan.decisions().get(1L).allocations().keySet()).containsExactly(1L);
  }

  private static AuctionLotMatcher.Plan plan(
      List<Row> rows, List<Lot> lots, List<LocalDate> dates) {
    var rules =
        new AuctionMatchingRules(
            1,
            Map.of("기타", "혼합"),
            Map.of(),
            List.of(),
            List.of(
                new AuctionMatchingRules.MarketRule(
                    "음성", true, true, List.of(QUALITY, GRADE, MEMO), Set.of("특", "특상"))),
            Set.of("CA15", "미니퍼플", "혼합"),
            6);
    return AuctionLotMatcher.plan(
        rows, lots, dates, Set.of(), Set.of(), Map::of, (id, date) -> Integer.MAX_VALUE, rules);
  }

  private static Lot lot(long id, String name, String grade, int quantity) {
    return new Lot(id, SHIP, "카틀레야", name, grade, quantity, quantity, Map.of(), Map.of());
  }

  private static Row row(
      long id,
      LocalDate date,
      String number,
      int line,
      String item,
      String grade,
      String memo,
      int quantity,
      long price) {
    return new Row(
        id,
        "음성",
        date,
        null,
        number,
        "fax",
        "1",
        line,
        item,
        null,
        grade,
        null,
        memo,
        false,
        null,
        quantity,
        price,
        price == 0,
        true);
  }
}
