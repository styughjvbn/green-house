package com.greenhouse.backend.sales.auction.web.dto;

import com.greenhouse.backend.sales.auction.domain.AuctionInspectionStatus;
import com.greenhouse.backend.sales.auction.domain.AuctionResultLine;
import java.time.LocalDate;
import java.time.LocalDateTime;

public record AuctionResultLineResponse(
    Long id,
    LocalDate auctionDate,
    String auctionGrade,
    Integer quantity,
    Integer unitPrice,
    Integer amount,
    String note,
    AuctionInspectionStatus inspectionStatus,
    boolean inferredFailure,
    LocalDateTime inferredFailureConfirmedAt,
    boolean failureConfirmationAllowed,
    boolean failureDismissalAllowed) {
  public static AuctionResultLineResponse from(AuctionResultLine line) {
    return new AuctionResultLineResponse(
        line.getId(),
        line.getAuctionDate(),
        line.getAuctionGrade(),
        line.getQuantity(),
        line.getUnitPrice(),
        line.getAmount(),
        line.getNote(),
        line.getInspectionStatus(),
        line.isInferredFailure(),
        line.getInferredFailureConfirmedAt(),
        line.isFailureConfirmationAllowed(),
        line.isFailureDismissalAllowed());
  }
}
