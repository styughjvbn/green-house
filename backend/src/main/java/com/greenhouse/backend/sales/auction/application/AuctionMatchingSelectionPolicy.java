package com.greenhouse.backend.sales.auction.application;

import com.greenhouse.backend.sales.auction.domain.AuctionShipmentLot;
import com.greenhouse.backend.sales.auction.domain.CollectedAuctionNormalization;
import com.greenhouse.backend.sales.auction.domain.CollectedAuctionRow;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository.Current;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/** 대사 화면에서 출하 품목과 수집 경매 결과를 직접 연결할 수 있는지 판단하는 단일 기준. */
final class AuctionMatchingSelectionPolicy {

  /** 결과 상태가 바뀌어 다시 조회해야 하는 사유. 확정 요청에서는 COLLECTED_RESULT_CHANGED로 처리한다. */
  static final Set<MatchingSelectionReason> STALE =
      EnumSet.of(
          MatchingSelectionReason.RESULT_LINKED,
          MatchingSelectionReason.RESULT_IDENTITY_CHANGED,
          MatchingSelectionReason.RESULT_IDENTITY_MISSING,
          MatchingSelectionReason.RESULT_VALUES_UNREADABLE,
          MatchingSelectionReason.RESULT_READING_REVIEW,
          MatchingSelectionReason.RESULT_GRADE_CONFLICT,
          MatchingSelectionReason.RESULT_FAILED,
          MatchingSelectionReason.MARKET_MISMATCH);

  /** 출하일과 경매일 범위가 맞지 않는 사유. 확정 요청에서는 COLLECTED_RESULT_OUTSIDE_MATCHING_WINDOW로 처리한다. */
  static final Set<MatchingSelectionReason> OUTSIDE_WINDOW =
      EnumSet.of(
          MatchingSelectionReason.AUCTION_DATE_OUTSIDE_WINDOW,
          MatchingSelectionReason.PRINTED_SHIPMENT_DATE_BEFORE_LOT);

  private AuctionMatchingSelectionPolicy() {}

  static boolean lotSelectable(AuctionShipmentLot lot, boolean hasSlip) {
    return hasSlip && lot.isCollectedMatchingAvailable() && lot.getWaitingQuantity() > 0;
  }

  /** 미확정 결과를 바로 연결하기 전에 사람이 판독값을 확인해야 하는 사유. */
  static List<MatchingSelectionReason> reviewReasons(
      Current current, CollectedAuctionRow values, Long correctionId) {
    var reasons = new ArrayList<MatchingSelectionReason>();
    if (current.identityChanged()) reasons.add(MatchingSelectionReason.RESULT_IDENTITY_CHANGED);
    if (!values.hasBusinessIdentity() || values.itemName() == null)
      reasons.add(MatchingSelectionReason.RESULT_IDENTITY_MISSING);
    if (!values.hasUsableQuantityAndAmount())
      reasons.add(MatchingSelectionReason.RESULT_VALUES_UNREADABLE);
    if (correctionId == null && !current.status().equals("MATCH_PENDING"))
      reasons.add(MatchingSelectionReason.RESULT_READING_REVIEW);
    if (CollectedAuctionNormalization.compare(values, values.memo()).conflictingGrade())
      reasons.add(MatchingSelectionReason.RESULT_GRADE_CONFLICT);
    return List.copyOf(reasons);
  }

  static AuctionMatchingWorkspaceService.MatchingResultState state(
      Current current, CollectedAuctionRow values, Long correctionId) {
    if (current.confirmedObservationId() != null)
      return current.status().equals("CORRECTION_REQUIRED")
          ? AuctionMatchingWorkspaceService.MatchingResultState.CORRECTION_REQUIRED
          : AuctionMatchingWorkspaceService.MatchingResultState.LINKED;
    if (!reviewReasons(current, values, correctionId).isEmpty())
      return AuctionMatchingWorkspaceService.MatchingResultState.REVIEW_REQUIRED;
    return Objects.equals(values.saleAmount(), 0L)
        ? AuctionMatchingWorkspaceService.MatchingResultState.FAILED
        : AuctionMatchingWorkspaceService.MatchingResultState.UNLINKED;
  }

  /** 대사 화면에서 직접 고를 수 있는 결과. 연결 확정 가능 여부는 {@link #resultIssues}로 다시 판단한다. */
  static boolean resultSelectable(AuctionMatchingWorkspaceService.MatchingResultState state) {
    return state != AuctionMatchingWorkspaceService.MatchingResultState.LINKED
        && state != AuctionMatchingWorkspaceService.MatchingResultState.CORRECTION_REQUIRED;
  }

  /** 대사 화면의 결과 묶음 연결을 막는 사유. 비어 있으면 출하 품목에 결과 전량을 연결할 수 있다. */
  static List<MatchingSelectionReason> resultIssues(
      Current current,
      CollectedAuctionRow values,
      Long correctionId,
      String lotMarket,
      LocalDate shipmentDate) {
    var reasons = new ArrayList<MatchingSelectionReason>();
    if (current.confirmedObservationId() != null) {
      reasons.add(MatchingSelectionReason.RESULT_LINKED);
      return List.copyOf(reasons);
    }
    reasons.addAll(reviewReasons(current, values, correctionId));
    if (reasons.isEmpty() && Objects.equals(values.saleAmount(), 0L))
      reasons.add(MatchingSelectionReason.RESULT_FAILED);
    if (!lotMarket.equals(values.market())) reasons.add(MatchingSelectionReason.MARKET_MISMATCH);
    var auctionDate = values.auctionDate();
    if (auctionDate == null
        || auctionDate.isBefore(shipmentDate)
        || auctionDate.isAfter(shipmentDate.plusDays(AuctionLotMatcher.MAX_SHIPMENT_AGE_DAYS)))
      reasons.add(MatchingSelectionReason.AUCTION_DATE_OUTSIDE_WINDOW);
    if (values.shipmentDate() != null && shipmentDate.isAfter(values.shipmentDate()))
      reasons.add(MatchingSelectionReason.PRINTED_SHIPMENT_DATE_BEFORE_LOT);
    return List.copyOf(reasons);
  }
}
