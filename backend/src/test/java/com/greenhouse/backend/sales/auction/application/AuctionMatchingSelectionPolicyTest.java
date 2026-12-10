package com.greenhouse.backend.sales.auction.application;

import static com.greenhouse.backend.sales.auction.application.MatchingSelectionReason.AUCTION_DATE_OUTSIDE_WINDOW;
import static com.greenhouse.backend.sales.auction.application.MatchingSelectionReason.MARKET_MISMATCH;
import static com.greenhouse.backend.sales.auction.application.MatchingSelectionReason.PRINTED_SHIPMENT_DATE_BEFORE_LOT;
import static com.greenhouse.backend.sales.auction.application.MatchingSelectionReason.RESULT_FAILED;
import static com.greenhouse.backend.sales.auction.application.MatchingSelectionReason.RESULT_LINKED;
import static com.greenhouse.backend.sales.auction.application.MatchingSelectionReason.RESULT_READING_REVIEW;
import static com.greenhouse.backend.sales.auction.application.MatchingSelectionReason.RESULT_VALUES_UNREADABLE;
import static org.assertj.core.api.Assertions.assertThat;

import com.greenhouse.backend.sales.auction.application.AuctionMatchingWorkspaceService.MatchingResultState;
import com.greenhouse.backend.sales.auction.domain.CollectedAuctionRow;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository.Current;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

class AuctionMatchingSelectionPolicyTest {

  private static final LocalDate SHIPMENT = LocalDate.of(2026, 6, 20);
  private static final LocalDate AUCTION = SHIPMENT.plusDays(1);

  @Test
  void acceptsAPendingSaleInsideTheShipmentWindow() {
    var values = row(AUCTION, null, 2, 1000L, 2000L, List.of());
    var current = current("MATCH_PENDING", null, values);

    assertThat(AuctionMatchingSelectionPolicy.state(current, values, null))
        .isEqualTo(MatchingResultState.UNLINKED);
    assertThat(AuctionMatchingSelectionPolicy.resultIssues(current, values, null, "음성", SHIPMENT))
        .isEmpty();
  }

  @Test
  void explainsWhyReviewAndFailedResultsCannotBeBatchLinked() {
    var reread = row(AUCTION, null, 2, 1000L, 2000L, List.of("row_amount_mismatch"));
    var review = current("REVIEW_REQUIRED", null, reread);
    var unreadable = row(AUCTION, null, 2, 1000L, 3000L, List.of());
    var failed = row(AUCTION, null, 1, 0L, 0L, List.of());

    assertThat(AuctionMatchingSelectionPolicy.state(review, reread, null))
        .isEqualTo(MatchingResultState.REVIEW_REQUIRED);
    assertThat(AuctionMatchingSelectionPolicy.resultSelectable(MatchingResultState.REVIEW_REQUIRED))
        .isTrue();
    assertThat(AuctionMatchingSelectionPolicy.resultIssues(review, reread, null, "음성", SHIPMENT))
        .containsExactly(RESULT_READING_REVIEW);
    assertThat(
            AuctionMatchingSelectionPolicy.resultIssues(
                current("MATCH_PENDING", null, unreadable), unreadable, null, "음성", SHIPMENT))
        .containsExactly(RESULT_VALUES_UNREADABLE);
    assertThat(
            AuctionMatchingSelectionPolicy.resultIssues(
                current("MATCH_PENDING", null, failed), failed, null, "음성", SHIPMENT))
        .containsExactly(RESULT_FAILED);
  }

  @Test
  void reportsDateAndMarketMismatchesTogether() {
    var late = SHIPMENT.plusDays(AuctionLotMatcher.MAX_SHIPMENT_AGE_DAYS + 1);
    var values = row(late, SHIPMENT.minusDays(1), 2, 1000L, 2000L, List.of());
    var current = current("MATCH_PENDING", null, values);

    assertThat(AuctionMatchingSelectionPolicy.resultIssues(current, values, null, "양재", SHIPMENT))
        .containsExactly(
            MARKET_MISMATCH, AUCTION_DATE_OUTSIDE_WINDOW, PRINTED_SHIPMENT_DATE_BEFORE_LOT);
  }

  @Test
  void linkedResultsAreNotSelectable() {
    var values = row(AUCTION, null, 2, 1000L, 2000L, List.of());
    var current = current("CONFIRMED", 1L, values);

    assertThat(AuctionMatchingSelectionPolicy.state(current, values, null))
        .isEqualTo(MatchingResultState.LINKED);
    assertThat(AuctionMatchingSelectionPolicy.resultSelectable(MatchingResultState.LINKED))
        .isFalse();
    assertThat(AuctionMatchingSelectionPolicy.resultIssues(current, values, null, "음성", SHIPMENT))
        .containsExactly(RESULT_LINKED);
  }

  private static CollectedAuctionRow row(
      LocalDate auctionDate,
      LocalDate shipmentDate,
      long quantity,
      Long unitPrice,
      Long saleAmount,
      List<String> checks) {
    return new CollectedAuctionRow(
        auctionDate,
        shipmentDate,
        "음성",
        "음성",
        "206-10",
        "기타란",
        null,
        null,
        null,
        quantity,
        unitPrice,
        saleAmount,
        List.of(),
        checks);
  }

  private static Current current(String status, Long confirmed, CollectedAuctionRow raw) {
    return new Current(
        1L, 1L, confirmed, "doc", "doc/fax.tif", 1, 1, 1, raw, status, false, List.of());
  }
}
