package com.greenhouse.backend.sales.auction.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

class AuctionResultPolicyTest {

  private static final LocalDate DATE = LocalDate.of(2026, 9, 8);

  @ParameterizedTest
  @EnumSource(
      value = AuctionAttemptStatus.class,
      names = {"SOLD", "PARTIALLY_SOLD", "FAILED", "RETURN_INFERRED"})
  void keepsResultRowsQuantitiesAndHistory(AuctionAttemptStatus status) {
    var lot = new AuctionShipmentLot("난", "품종", "A", null, 10);
    int sold =
        status == AuctionAttemptStatus.SOLD
            ? 10
            : status == AuctionAttemptStatus.PARTIALLY_SOLD ? 3 : 0;
    lot.recordResult(
        DATE,
        null,
        status,
        List.of(line(sold, 100)),
        null,
        " memo ",
        LocalDateTime.of(2026, 9, 8, 1, 2));
    assertThat(lot.getSoldQuantity()).isEqualTo(sold);
    assertThat(lot.getReturnedQuantity())
        .isEqualTo(status == AuctionAttemptStatus.RETURN_INFERRED ? 10 : 0);
    assertThat(lot.getAttempts())
        .singleElement()
        .satisfies(
            attempt -> {
              assertThat(attempt.getAttemptNo()).isEqualTo(1);
              assertThat(attempt.getAttemptStatus()).isEqualTo(status);
              assertThat(attempt.getMemo()).isEqualTo("memo");
              assertThat(
                      attempt.getResultLines().stream()
                          .mapToInt(AuctionResultLine::getQuantity)
                          .sum())
                  .isEqualTo(10);
              assertThat(
                      attempt.getResultLines().stream()
                          .mapToInt(AuctionResultLine::getAmount)
                          .sum())
                  .isEqualTo(sold * 100);
            });
    assertThat(lot.getStatusHistory()).hasSize(1);
  }

  @Test
  void marksALargeLotSoldWhenCollectedResultsReachItsShippedQuantity() {
    var lot = new AuctionShipmentLot("난", "품종", "A", null, 210);
    var firstAuction = DATE.atStartOfDay();
    lot.recordCollectedResult(DATE, 165, 100, null, null, firstAuction);
    assertThat(lot.getCurrentStatus()).isEqualTo(AuctionLotStatus.PARTIALLY_SOLD);
    assertThat(lot.getWaitingQuantity()).isEqualTo(45);

    var nextAuction = DATE.plusDays(7);
    lot.recordCollectedResult(nextAuction, 45, 100, null, null, nextAuction.atStartOfDay());
    assertThat(lot.getCurrentStatus()).isEqualTo(AuctionLotStatus.SOLD);
    assertThat(lot.getWaitingQuantity()).isZero();
    assertThat(lot.getStatusHistory().getLast().getNewStatus()).isEqualTo(AuctionLotStatus.SOLD);
  }

  @Test
  void limitsABackdatedSaleToTheBalanceNeededByLaterFailureRows() {
    var lot = new AuctionShipmentLot("난", "품종", "A", null, 50);
    var nextDay = DATE.plusDays(1);
    var lastDay = DATE.plusDays(2);
    lot.recordCollectedResult(nextDay, 15, 100, null, null, nextDay.atStartOfDay());
    lot.recordCollectedResult(nextDay, 30, 0, null, null, nextDay.atStartOfDay());
    lot.recordCollectedResult(lastDay, 20, 100, null, null, lastDay.atStartOfDay());
    assertThat(lot.getWaitingQuantity()).isEqualTo(15);
    assertThat(lot.collectedSaleCapacity(DATE, lot.getAttempts())).isEqualTo(5);

    assertThatThrownBy(
            () -> lot.recordCollectedResult(DATE, 6, 100, null, null, lastDay.atStartOfDay()))
        .hasMessageContaining("반영 가능 수량");
    assertThatThrownBy(
            () -> lot.recordCollectedResult(DATE, 5, 0, null, null, lastDay.atStartOfDay()))
        .hasMessageContaining("반영 가능 수량");
    assertThatThrownBy(
            () -> lot.recordCollectedResult(DATE, 5, 100, null, null, lastDay.atStartOfDay(), true))
        .hasMessageContaining("반영 가능 수량");

    lot.recordCollectedResult(DATE, 5, 100, null, null, lastDay.atStartOfDay());
    assertThat(lot.getWaitingQuantity()).isEqualTo(10);
    assertThat(lot.getAttempts())
        .extracting(AuctionAttempt::getAuctionDate)
        .containsExactly(DATE, nextDay, lastDay);
    assertThat(lot.getAttempts()).extracting(AuctionAttempt::getAttemptNo).containsExactly(1, 2, 3);
    assertThat(lot.getAttempts().get(1).getResultLines())
        .extracting(AuctionResultLine::getQuantity)
        .containsExactly(15, 30);
  }

  @Test
  void keepsBackdatedSalesBlockedAfterAManualAuction() {
    var lot = new AuctionShipmentLot("난", "품종", "A", null, 30);
    var later = DATE.plusDays(1);
    lot.recordResult(
        later,
        3,
        AuctionAttemptStatus.PARTIALLY_SOLD,
        List.of(line(15, 100)),
        null,
        null,
        later.atStartOfDay());
    assertThat(lot.getWaitingQuantity()).isEqualTo(15);
    assertThat(lot.collectedSaleCapacity(DATE, lot.getAttempts())).isZero();
    assertThatThrownBy(
            () -> lot.recordCollectedResult(DATE, 15, 100, null, null, later.atStartOfDay()))
        .hasMessageContaining("반영 가능 수량");
    assertThat(lot.getAttempts()).extracting(AuctionAttempt::getAttemptNo).containsExactly(3);
  }

  @ParameterizedTest
  @NullSource
  @ValueSource(strings = {"", "   ", " B "})
  void keepsReportedGradeSeparateFromShipmentGrade(String grade) {
    var lot = new AuctionShipmentLot("난", "품종", "A", null, 10);
    lot.recordResult(
        DATE,
        null,
        AuctionAttemptStatus.PARTIALLY_SOLD,
        List.of(new AuctionResultLineInput(grade, 3, 100, null, null)),
        null,
        null,
        LocalDateTime.of(2026, 9, 8, 1, 2));
    var rows = lot.getAttempts().getFirst().getResultLines();
    assertThat(rows.getFirst().getAuctionGrade())
        .isEqualTo(grade == null || grade.isBlank() ? null : "B");
    assertThat(rows.getLast().getAuctionGrade()).isNull();
    assertThat(lot.getShipmentGrade()).isEqualTo("A");
  }

  @ParameterizedTest
  @EnumSource(
      value = AuctionAttemptStatus.class,
      names = {"FAILED", "RETURN_INFERRED"})
  void generatedResultsDoNotInferGradeFromShipment(AuctionAttemptStatus status) {
    var lot = new AuctionShipmentLot("난", "품종", "A", null, 10);
    lot.recordResult(DATE, null, status, null, null, null, LocalDateTime.of(2026, 9, 8, 1, 2));
    assertThat(lot.getAttempts().getFirst().getResultLines())
        .singleElement()
        .satisfies(line -> assertThat(line.getAuctionGrade()).isNull());
  }

  @Test
  void rejectsDuplicateAttemptsAndInvalidTotalsBeforeChangingLot() {
    var lot = new AuctionShipmentLot("난", "품종", "A", null, 10);
    assertThatThrownBy(
            () ->
                lot.recordResult(
                    DATE,
                    1,
                    AuctionAttemptStatus.SOLD,
                    List.of(line(9, 100)),
                    null,
                    null,
                    LocalDateTime.of(2026, 9, 8, 1, 2)))
        .isInstanceOf(IllegalArgumentException.class);
    assertThat(lot.getAttempts()).isEmpty();
    lot.recordResult(
        DATE, 1, AuctionAttemptStatus.FAILED, null, null, null, LocalDateTime.of(2026, 9, 8, 1, 2));
    assertThatThrownBy(
            () ->
                lot.recordResult(
                    DATE,
                    1,
                    AuctionAttemptStatus.FAILED,
                    null,
                    null,
                    null,
                    LocalDateTime.of(2026, 9, 8, 1, 2)))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("같은 경매일");
    assertThat(lot.getAttempts()).hasSize(1);
    assertThat(lot.getWaitingQuantity()).isEqualTo(10);
  }

  @Test
  void rejectsOverflowAndKeepsPartialReturnRules() {
    var lot = new AuctionShipmentLot("난", "품종", "A", null, 10);
    assertThatThrownBy(
            () ->
                lot.recordResult(
                    DATE,
                    null,
                    AuctionAttemptStatus.SOLD,
                    List.of(line(10, 1000000000)),
                    null,
                    null,
                    LocalDateTime.of(2026, 9, 8, 1, 2)))
        .isInstanceOf(IllegalArgumentException.class);
    assertThat(lot.getAttempts()).isEmpty();
    assertThatThrownBy(
            () -> lot.confirmReturn(1, DATE, null, null, LocalDateTime.of(2026, 9, 8, 1, 2)))
        .isInstanceOf(IllegalArgumentException.class);
    lot.recordResult(
        DATE,
        null,
        AuctionAttemptStatus.RETURN_INFERRED,
        null,
        null,
        null,
        LocalDateTime.of(2026, 9, 8, 1, 2));
    lot.confirmReturn(4, DATE, "담당자", null, LocalDateTime.of(2026, 9, 8, 1, 2));
    assertThat(lot.getReturnedQuantity()).isEqualTo(4);
    assertThat(lot.getWaitingQuantity()).isEqualTo(6);
    assertThat(lot.getCurrentStatus()).isEqualTo(AuctionLotStatus.PARTIALLY_RETURNED);
  }

  private AuctionResultLineInput line(int quantity, int price) {
    return new AuctionResultLineInput(null, quantity, price, null, null);
  }
}
