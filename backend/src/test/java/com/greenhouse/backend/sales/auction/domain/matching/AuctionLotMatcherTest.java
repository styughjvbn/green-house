package com.greenhouse.backend.sales.auction.domain.matching;

import static com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher.Reason.*;
import static org.assertj.core.api.Assertions.assertThat;

import com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher.Lot;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher.Row;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class AuctionLotMatcherTest {

  private static final LocalDate SHIP = LocalDate.of(2026, 6, 21);
  private static final LocalDate FIRST = SHIP.plusDays(1);
  private static final LocalDate SECOND = SHIP.plusDays(10);

  @Test
  void choosesCloserShipmentEvenWhenOlderLotWouldBeFilledExactly() {
    var auction = LocalDate.of(2026, 9, 25);
    var old = new Lot(1, auction.minusDays(15), "카틀레야", "미니퍼플", "2", 15, 15, Map.of(), Map.of());
    var recent = new Lot(2, auction.minusDays(5), "카틀레야", "미니퍼플", "2", 30, 30, Map.of(), Map.of());
    var sale = row(1, auction, "234-10", 1, "미니퍼플", "2송이", null, 15, 5000);
    var plan = AuctionLotMatcher.plan(List.of(sale), List.of(old, recent), List.of(auction));
    assertThat(plan.decisions().get(1L).lotId()).isEqualTo(2L);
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
    var plan = AuctionLotMatcher.plan(rows, List.of(inside, outside), List.of(auction));
    for (var row : rows)
      assertThat(plan.candidates().get(row.id()))
          .extracting(AuctionLotMatcher.Candidate::lotId)
          .containsExactly(1L);
  }

  @Test
  void reproducesPartialSaleAndRecalculatesWhenTheThirtyUnitLotArrives() {
    var low = lot(1, "미니퍼플", "2송이", 60);
    var high = lot(2, "미니퍼플", "3송이~", 30);
    var first = row(1, FIRST, "233-10", 1, "미니퍼플", "특상", null, 30, 6500);
    var second = row(2, SECOND, "244-10", 1, "미니퍼플", "특상", null, 15, 4000);
    var third = row(3, SECOND, "244-20", 2, "미니퍼플", "특상", null, 15, 4000);
    var fourth = row(4, SECOND, "244-30", 3, "미니퍼플", "특상", null, 15, 4000);
    var rows = List.of(first, second, third, fourth);
    var dates = List.of(FIRST, SECOND);
    assertThat(AuctionLotMatcher.plan(rows, List.of(low), dates).decisions().get(1L).lotId())
        .isNull();
    var plan =
        AuctionLotMatcher.plan(List.of(fourth, second, first, third), List.of(high, low), dates);
    assertThat(plan.decisions().get(1L).lotId()).isEqualTo(2L);
    assertThat(plan.decisions().get(2L).lotId()).isEqualTo(1L);
    assertThat(plan.decisions().get(3L).lotId()).isEqualTo(1L);
    assertThat(plan.decisions().get(4L).lotId()).isEqualTo(1L);
    var reversedPrice =
        AuctionLotMatcher.plan(
            List.of(
                row(1, FIRST, "233-10", 1, "미니퍼플", "특상", null, 30, 1000), second, third, fourth),
            List.of(low, high),
            dates);
    assertThat(reversedPrice.decisions()).isEqualTo(plan.decisions());
  }

  @Test
  void tiedAllocationsRemainUnassignedAndNumericGradesIgnoreUnits() {
    var a = lot(1, "미니퍼플", "2-3대", 30);
    var b = lot(2, "미니퍼플", "외대", 30);
    var c = lot(3, "미니퍼플", "2송이", 30);
    var result = row(1, FIRST, "233-10", 1, "미니퍼플", "2대", null, 30, 5000);
    var plan = AuctionLotMatcher.plan(List.of(result), List.of(a, b, c), List.of(FIRST));
    assertThat(plan.candidates().get(1L))
        .extracting(AuctionLotMatcher.Candidate::lotId)
        .containsExactly(1L, 3L);
    var ambiguous =
        AuctionLotMatcher.plan(
            List.of(result), List.of(a, lot(4, "미니퍼플", "2대", 30)), List.of(FIRST));
    assertThat(ambiguous.decisions().get(1L).reason()).isEqualTo(MULTIPLE_ALLOCATIONS);
  }

  @Test
  void matchesOpenNumericMemoAndUsesMixedGradeAsVarietyEvidence() {
    var open = row(1, FIRST, "214-60", 1, "카틀레야", "특상", "3송이-", 15, 6500);
    var mixed = row(2, FIRST, "214-70", 2, "카틀레야(기타)", "혼합", null, 15, 4000);
    var plan =
        AuctionLotMatcher.plan(
            List.of(open, mixed),
            List.of(lot(1, "CA15", "3~", 15), lot(2, "혼합", null, 15)),
            List.of(FIRST));
    assertThat(plan.decisions().get(1L).lotId()).isEqualTo(1L);
    assertThat(plan.decisions().get(2L).lotId()).isEqualTo(2L);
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
    var plan = AuctionLotMatcher.plan(rows, List.of(mini, ca), dates);
    assertThat(plan.decisions().get(1L).lotId()).isEqualTo(1L);
    assertThat(plan.decisions().get(2L).lotId()).isEqualTo(2L);
    assertThat(plan.decisions().get(3L).lotId()).isEqualTo(2L);
    for (var date : List.of(SHIP, SHIP.plusDays(7))) {
      assertThat(
              AuctionLotMatcher.plan(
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
    var plan = AuctionLotMatcher.plan(List.of(unsold), List.of(soldLater), List.of(FIRST, SECOND));
    assertThat(plan.decisions().get(1L).reason()).isEqualTo(UNIQUE_FAILED_CANDIDATE);
    assertThat(plan.decisions().get(1L).lotId()).isEqualTo(1L);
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
