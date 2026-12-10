package com.greenhouse.backend.sales.auction.domain;

import com.greenhouse.backend.common.domain.BaseEntity;
import com.greenhouse.backend.common.exception.ConflictException;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.SequenceGenerator;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Entity
@Table(name = "auction_result_lines")
public class AuctionResultLine extends BaseEntity {

  @Id
  @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "auction_result_lines_id_seq")
  @SequenceGenerator(
      name = "auction_result_lines_id_seq",
      sequenceName = "auction_result_lines_id_seq",
      allocationSize = 50)
  private Long id;

  @ManyToOne(fetch = FetchType.LAZY, optional = false)
  @JoinColumn(name = "auction_attempt_id", nullable = false)
  private AuctionAttempt auctionAttempt;

  @Column(name = "auction_date", nullable = false)
  private LocalDate auctionDate;

  @Column(name = "auction_grade")
  private String auctionGrade;

  @Column(nullable = false)
  private Integer quantity;

  @Column(name = "unit_price", nullable = false)
  private Integer unitPrice;

  @Column(nullable = false)
  private Integer amount;

  @Column(columnDefinition = "text")
  private String note;

  @Enumerated(EnumType.STRING)
  @Column(name = "inspection_status", nullable = false)
  private AuctionInspectionStatus inspectionStatus;

  // The current quantity can shrink when an earlier or same-day result is linked.
  @Column(name = "inferred_failure_initial_quantity")
  private Integer inferredFailureInitialQuantity;

  @Column(name = "inferred_failure_confirmed_at")
  private LocalDateTime inferredFailureConfirmedAt;

  @Column(name = "inferred_failure_confirmed_by", columnDefinition = "text")
  private String inferredFailureConfirmedBy;

  // Set when an operator cancels the inference: the lot was not offered or did not fail that day.
  @Column(name = "inferred_failure_dismissed_at")
  private LocalDateTime inferredFailureDismissedAt;

  @Column(name = "inferred_failure_dismissed_by", columnDefinition = "text")
  private String inferredFailureDismissedBy;

  public AuctionResultLine(
      LocalDate date,
      String grade,
      Integer quantity,
      Integer unitPrice,
      Integer amount,
      String note,
      AuctionInspectionStatus inspectionStatus) {
    auctionDate = date;
    auctionGrade = grade;
    this.quantity = quantity;
    this.unitPrice = unitPrice;
    this.amount = amount;
    this.note = note;
    this.inspectionStatus = inspectionStatus;
  }

  void setAuctionAttempt(AuctionAttempt attempt) {
    auctionAttempt = attempt;
  }

  static AuctionResultLine inferredFailure(LocalDate date, int quantity) {
    var line =
        new AuctionResultLine(
            date, null, quantity, 0, 0, "결과 미확인 유찰 추정", AuctionInspectionStatus.NORMAL);
    line.inferredFailureInitialQuantity = quantity;
    return line;
  }

  public boolean isInferredFailure() {
    return inferredFailureInitialQuantity != null;
  }

  public boolean isUnconfirmedInferredFailure() {
    return isInferredFailure() && inferredFailureConfirmedAt == null;
  }

  public boolean isDismissedInferredFailure() {
    return inferredFailureDismissedAt != null;
  }

  public boolean isFailureConfirmationAllowed() {
    return isUnconfirmedInferredFailure() && !isDismissedInferredFailure() && quantity > 0;
  }

  public boolean isFailureDismissalAllowed() {
    return isFailureConfirmationAllowed();
  }

  public boolean isEffective() {
    return !isInferredFailure() || quantity > 0;
  }

  void confirmInferredFailure(int expectedQuantity, LocalDateTime at, String actor) {
    if (!isInferredFailure() || quantity <= 0 || quantity != expectedQuantity)
      throw new ConflictException(
          "AUCTION_INFERRED_FAILURE_CHANGED", "유찰 추정 수량이 바뀌었습니다. 경매 이력을 다시 확인해 주세요.");
    if (inferredFailureConfirmedAt == null) {
      inferredFailureConfirmedAt = at.truncatedTo(ChronoUnit.MICROS);
      inferredFailureConfirmedBy = actor;
    }
  }

  void dismissInferredFailure(int expectedQuantity, LocalDateTime at, String actor) {
    if (isDismissedInferredFailure()) return;
    if (!isFailureDismissalAllowed() || quantity != expectedQuantity)
      throw new ConflictException(
          "AUCTION_INFERRED_FAILURE_CHANGED", "유찰 추정 수량이 바뀌었습니다. 경매 이력을 다시 확인해 주세요.");
    quantity = 0;
    inferredFailureDismissedAt = at.truncatedTo(ChronoUnit.MICROS);
    inferredFailureDismissedBy = actor;
  }

  void reconcileInferredFailure(int remaining) {
    // A dismissed round stays out of the lot's history even when later results arrive.
    if (isDismissedInferredFailure()) return;
    quantity = Math.min(inferredFailureInitialQuantity, remaining);
  }
}
