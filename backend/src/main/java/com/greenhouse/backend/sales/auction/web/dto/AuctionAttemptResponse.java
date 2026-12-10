package com.greenhouse.backend.sales.auction.web.dto;

import com.greenhouse.backend.sales.auction.domain.AuctionAttempt;
import com.greenhouse.backend.sales.auction.domain.AuctionAttemptStatus;
import com.greenhouse.backend.sales.auction.domain.AuctionResultLine;
import java.time.LocalDate;
import java.util.List;

public record AuctionAttemptResponse(
    Long id,
    LocalDate auctionDate,
    Integer attemptNo,
    AuctionAttemptStatus attemptStatus,
    String failedReason,
    String memo,
    List<AuctionResultLineResponse> resultLines) {
  /**
   * @param displayNo the round number among the rounds the lot shows; hidden inferred rounds do not
   *     take a number.
   */
  public static AuctionAttemptResponse from(AuctionAttempt attempt, int displayNo) {
    return new AuctionAttemptResponse(
        attempt.getId(),
        attempt.getAuctionDate(),
        displayNo,
        attempt.getAttemptStatus(),
        attempt.getFailedReason(),
        attempt.getMemo(),
        attempt.getResultLines().stream()
            .filter(AuctionResultLine::isEffective)
            .map(AuctionResultLineResponse::from)
            .toList());
  }
}
