package com.greenhouse.backend.sales.auction.domain;

import com.greenhouse.backend.common.domain.BaseEntity;
import jakarta.persistence.CascadeType;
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
import jakarta.persistence.OneToMany;
import jakarta.persistence.SequenceGenerator;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Entity
@Table(name = "auction_attempts")
public class AuctionAttempt extends BaseEntity {

  public static final Comparator<AuctionAttempt> CHRONOLOGICAL_ORDER =
      Comparator.comparing(AuctionAttempt::getAuctionDate)
          .thenComparing(AuctionAttempt::getAttemptNo);

  @Id
  @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "auction_attempts_id_seq")
  @SequenceGenerator(
      name = "auction_attempts_id_seq",
      sequenceName = "auction_attempts_id_seq",
      allocationSize = 50)
  private Long id;

  @ManyToOne(fetch = FetchType.LAZY, optional = false)
  @JoinColumn(name = "shipment_lot_id", nullable = false)
  private AuctionShipmentLot shipmentLot;

  @Column(name = "auction_date", nullable = false)
  private LocalDate auctionDate;

  @Column(name = "attempt_no", nullable = false)
  private Integer attemptNo;

  @Enumerated(EnumType.STRING)
  @Column(name = "attempt_status", nullable = false)
  private AuctionAttemptStatus attemptStatus;

  @Column(nullable = false)
  private boolean collected;

  void markCollected() {
    collected = true;
  }

  void advanceAttemptNo() {
    attemptNo = Math.incrementExact(attemptNo);
  }

  @Column(name = "failed_reason")
  private String failedReason;

  @Column(columnDefinition = "text")
  private String memo;

  @OneToMany(mappedBy = "auctionAttempt", cascade = CascadeType.ALL, orphanRemoval = true)
  private List<AuctionResultLine> resultLines = new ArrayList<>();

  public AuctionAttempt(
      LocalDate date, Integer no, AuctionAttemptStatus status, String failedReason, String memo) {
    auctionDate = date;
    attemptNo = no;
    attemptStatus = status;
    this.failedReason = failedReason;
    this.memo = memo;
  }

  void setShipmentLot(AuctionShipmentLot lot) {
    shipmentLot = lot;
  }

  public void addResultLine(AuctionResultLine line) {
    resultLines.add(line);
    line.setAuctionAttempt(this);
  }

  public void updateStatus(AuctionAttemptStatus status) {
    attemptStatus = status;
  }

  public void recalculateStatus() {
    boolean hasSold = resultLines.stream().anyMatch(line -> line.getAmount() > 0);
    boolean hasFailed =
        resultLines.stream().anyMatch(line -> line.isEffective() && line.getAmount() == 0);
    boolean hasReturn =
        resultLines.stream()
            .anyMatch(
                line -> line.getInspectionStatus() == AuctionInspectionStatus.RETURN_INFERRED);
    if (hasReturn) attemptStatus = AuctionAttemptStatus.RETURN_INFERRED;
    else if (hasSold && hasFailed) attemptStatus = AuctionAttemptStatus.PARTIALLY_SOLD;
    else if (hasSold) attemptStatus = AuctionAttemptStatus.SOLD;
    else attemptStatus = AuctionAttemptStatus.FAILED;
  }

  boolean isInferenceOnly() {
    return !resultLines.isEmpty()
        && resultLines.stream().allMatch(AuctionResultLine::isUnconfirmedInferredFailure);
  }

  public boolean isCancelledInference() {
    return isInferenceOnly() && resultLines.stream().noneMatch(AuctionResultLine::isEffective);
  }
}
