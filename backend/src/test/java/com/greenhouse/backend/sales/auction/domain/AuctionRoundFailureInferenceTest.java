package com.greenhouse.backend.sales.auction.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.greenhouse.backend.common.exception.ConflictException;
import com.greenhouse.backend.sales.api.partner.PartnerType;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class AuctionRoundFailureInferenceTest {

  private static final LocalDate SHIPMENT = LocalDate.of(2026, 9, 7);
  private static final LocalDate DATE = SHIPMENT.plusDays(1);
  private static final LocalDateTime AT = LocalDateTime.of(2026, 9, 9, 1, 0);

  @Test
  void infersTheUnknownQuantityWithoutChangingLotQuantitiesOrStatus() {
    var lot = lot(10);
    assertThat(lot.unknownRoundQuantity(SHIPMENT)).isZero();
    assertThat(lot.unknownRoundQuantity(DATE)).isEqualTo(10);

    lot.inferRoundFailure(DATE, 10);

    assertThat(lot.getCurrentStatus()).isEqualTo(AuctionLotStatus.WAITING);
    assertThat(lot.getWaitingQuantity()).isEqualTo(10);
    assertThat(lot.getStatusHistory()).isEmpty();
    assertThat(lot.getAttempts())
        .singleElement()
        .satisfies(
            attempt -> {
              assertThat(attempt.isCollected()).isTrue();
              assertThat(attempt.getResultLines())
                  .singleElement()
                  .satisfies(line -> assertThat(line.isUnconfirmedInferredFailure()).isTrue());
            });
    assertThat(lot.unknownRoundQuantity(DATE)).isZero();
    assertThatThrownBy(() -> lot.inferRoundFailure(DATE, 10)).isInstanceOf(ConflictException.class);
  }

  @Test
  void infersOnlyTheBalanceTheResultSheetLeavesUnknown() {
    var omitted = lot(10);
    omitted.recordCollectedResult(DATE, 6, 1000, null, null, AT);
    assertThat(omitted.unknownRoundQuantity(DATE)).isEqualTo(4);

    var listed = lot(10);
    listed.recordCollectedResult(DATE, 6, 1000, null, null, AT);
    listed.recordCollectedResult(DATE, 4, 0, null, null, AT);
    assertThat(listed.unknownRoundQuantity(DATE)).isZero();
    assertThat(listed.unknownRoundQuantity(DATE.plusDays(3))).isEqualTo(4);
  }

  @Test
  void manualResultReplacesAnInferenceOnTheSameDay() {
    var lot = lot(10);
    lot.inferRoundFailure(DATE, 10);

    lot.recordResult(
        DATE,
        null,
        AuctionAttemptStatus.SOLD,
        List.of(new AuctionResultLineInput(null, 10, 1000, null, null)),
        null,
        null,
        AT);

    assertThat(lot.getSoldQuantity()).isEqualTo(10);
    assertThat(
            lot.getAttempts().stream()
                .flatMap(attempt -> attempt.getResultLines().stream())
                .filter(AuctionResultLine::isInferredFailure))
        .singleElement()
        .satisfies(line -> assertThat(line.getQuantity()).isZero());
  }

  @Test
  void dismissedInferenceStaysOutOfLaterReconciliationAndInference() {
    var lot = lot(10);
    lot.inferRoundFailure(DATE, 10);
    var line = lot.getAttempts().getFirst().getResultLines().getFirst();

    assertThatThrownBy(() -> line.dismissInferredFailure(9, AT, "operator"))
        .isInstanceOf(ConflictException.class);
    line.dismissInferredFailure(10, AT, "operator");
    line.dismissInferredFailure(10, AT, "operator");

    assertThat(line.getQuantity()).isZero();
    assertThat(line.getInferredFailureInitialQuantity()).isEqualTo(10);
    assertThat(line.isFailureConfirmationAllowed()).isFalse();
    assertThat(line.isFailureDismissalAllowed()).isFalse();
    assertThat(lot.getAttempts().getFirst().isCancelledInference()).isTrue();
    assertThat(lot.unknownRoundQuantity(DATE)).isZero();
    assertThat(lot.getCurrentStatus()).isEqualTo(AuctionLotStatus.WAITING);

    lot.recordCollectedResult(DATE, 4, 1000, null, null, AT);
    assertThat(line.getQuantity()).isZero();
  }

  @Test
  void confirmedFailureMakesALotWithoutOutcomeWaitForReauction() {
    var lot = lot(10);
    lot.inferRoundFailure(DATE, 10);
    var line = identified(lot.getAttempts().getFirst().getResultLines().getFirst(), 1L);

    lot.confirmInferredRoundFailure(1L, 10, AT, "operator");
    lot.confirmInferredRoundFailure(1L, 10, AT, "operator");

    assertThat(line.isUnconfirmedInferredFailure()).isFalse();
    assertThat(lot.getCurrentStatus()).isEqualTo(AuctionLotStatus.REAUCTION_WAITING);
    assertThat(lot.getStatusHistory())
        .singleElement()
        .satisfies(history -> assertThat(history.getReason()).isEqualTo("유찰 추정 확인"));
  }

  @Test
  void confirmedEarlierFailureLeavesTheStatusALaterSaleDecided() {
    var lot = lot(10);
    lot.inferRoundFailure(DATE, 10);
    var line = identified(lot.getAttempts().getFirst().getResultLines().getFirst(), 1L);
    lot.recordCollectedResult(DATE.plusDays(3), 4, 1000, null, null, AT);
    int history = lot.getStatusHistory().size();

    lot.confirmInferredRoundFailure(1L, line.getQuantity(), AT, "operator");

    assertThat(lot.getCurrentStatus()).isEqualTo(AuctionLotStatus.PARTIALLY_SOLD);
    assertThat(lot.getStatusHistory()).hasSize(history);
  }

  @Test
  void cancellingEveryInferenceReopensQuantityAdjustment() {
    var lot = lot(10);
    lot.inferRoundFailure(DATE, 10);
    lot.inferRoundFailure(DATE.plusDays(3), 10);
    assertThat(lot.isQuantityAdjustmentAllowed()).isFalse();

    lot.getAttempts()
        .getFirst()
        .getResultLines()
        .getFirst()
        .dismissInferredFailure(10, AT, "operator");
    assertThat(lot.isQuantityAdjustmentAllowed()).isFalse();

    lot.getAttempts()
        .getLast()
        .getResultLines()
        .getFirst()
        .dismissInferredFailure(10, AT, "operator");
    assertThat(lot.isQuantityAdjustmentAllowed()).isTrue();
  }

  @Test
  void keepsManualResultsBlockedByARecordedCollectedResult() {
    var lot = lot(10);
    lot.recordCollectedResult(DATE, 4, 1000, null, null, AT);

    assertThatThrownBy(
            () ->
                lot.recordResult(
                    DATE, null, AuctionAttemptStatus.FAILED, List.of(), null, null, AT))
        .isInstanceOf(ConflictException.class);
  }

  private static AuctionResultLine identified(AuctionResultLine line, long id) {
    ReflectionTestUtils.setField(line, "id", id);
    return line;
  }

  private static AuctionShipmentLot lot(int quantity) {
    var shipment = new AuctionShipment(SHIPMENT, 1L, PartnerType.AUCTION_HOUSE);
    var lot = new AuctionShipmentLot("난", "품종", "A", null, quantity);
    shipment.addLot(lot);
    return lot;
  }
}
