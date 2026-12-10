package com.greenhouse.backend.sales.auction.web;

import com.greenhouse.backend.common.api.ApiResponse;
import com.greenhouse.backend.common.api.PageResponse;
import com.greenhouse.backend.sales.auction.application.AuctionArrivalCommand;
import com.greenhouse.backend.sales.auction.application.AuctionFollowUpCommand;
import com.greenhouse.backend.sales.auction.application.AuctionFollowUpService;
import com.greenhouse.backend.sales.auction.application.AuctionMatchingWorkspaceService;
import com.greenhouse.backend.sales.auction.application.AuctionMatchingWorkspaceService.BatchDirection;
import com.greenhouse.backend.sales.auction.application.AuctionMatchingWorkspaceService.MatchingAuctionBatch;
import com.greenhouse.backend.sales.auction.application.AuctionMatchingWorkspaceService.MatchingContext;
import com.greenhouse.backend.sales.auction.application.AuctionMatchingWorkspaceService.MatchingEntry;
import com.greenhouse.backend.sales.auction.application.AuctionMatchingWorkspaceService.MatchingShipmentBatch;
import com.greenhouse.backend.sales.auction.application.AuctionTrackingService;
import com.greenhouse.backend.sales.auction.application.CancelAuctionArrivalCommand;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReviewService;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReviewService.ConfirmMatchingWorkspace;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReviewService.MatchingSelectionCheck;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReviewService.MatchingWorkspaceConfirmation;
import com.greenhouse.backend.sales.auction.application.RecordAuctionResultCommand;
import com.greenhouse.backend.sales.auction.domain.AuctionLotStatus;
import com.greenhouse.backend.sales.auction.web.dto.AuctionArrivalResponse;
import com.greenhouse.backend.sales.auction.web.dto.AuctionFailureConfirmationRequest;
import com.greenhouse.backend.sales.auction.web.dto.AuctionFailureDismissalRequest;
import com.greenhouse.backend.sales.auction.web.dto.AuctionFollowUpResponse;
import com.greenhouse.backend.sales.auction.web.dto.AuctionFollowUpResult;
import com.greenhouse.backend.sales.auction.web.dto.AuctionLotAdjustmentRequest;
import com.greenhouse.backend.sales.auction.web.dto.AuctionLotResponse;
import com.greenhouse.backend.sales.auction.web.dto.AuctionLotReturnRequest;
import com.greenhouse.backend.sales.auction.web.dto.AuctionLotStatusRequest;
import com.greenhouse.backend.sales.auction.web.dto.AuctionTrackingSummaryResponse;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.validation.Valid;
import java.security.Principal;
import java.time.LocalDate;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class AuctionTrackingController {

  private final AuctionTrackingService trackingService;
  private final AuctionFollowUpService followUpService;
  private final AuctionMatchingWorkspaceService workspace;
  private final CollectedAuctionReviewService collectedReview;

  @GetMapping("/auction-matching/entry")
  public ApiResponse<MatchingEntry> matchingEntry(
      @RequestParam(required = false) Long lotId, @RequestParam(required = false) Long resultId) {
    return ApiResponse.ok(workspace.entry(lotId, resultId));
  }

  @GetMapping("/auction-matching/shipments")
  public ApiResponse<MatchingShipmentBatch> matchingShipmentBatch(
      @RequestParam long marketId,
      @RequestParam @jakarta.validation.constraints.Size(max = 180) String anchor,
      @RequestParam(defaultValue = "INITIAL") BatchDirection direction) {
    return ApiResponse.ok(workspace.shipmentBatch(marketId, anchor, direction));
  }

  @GetMapping("/auction-matching/results")
  public ApiResponse<MatchingAuctionBatch> matchingAuctionBatch(
      @RequestParam long marketId,
      @RequestParam @jakarta.validation.constraints.Size(max = 180) String anchor,
      @RequestParam(defaultValue = "INITIAL") BatchDirection direction) {
    return ApiResponse.ok(workspace.auctionBatch(marketId, anchor, direction));
  }

  @GetMapping("/auction-matching/check")
  @Operation(summary = "대사 화면 선택 조합의 연결 가능 여부와 사유 조회")
  public ApiResponse<MatchingSelectionCheck> checkMatching(
      @RequestParam long lotId, @RequestParam List<Long> resultIds) {
    return ApiResponse.ok(collectedReview.checkWorkspace(lotId, resultIds));
  }

  @PostMapping("/auction-matching/confirm")
  public ApiResponse<MatchingWorkspaceConfirmation> confirmMatching(
      @Valid @RequestBody ConfirmMatchingWorkspace request, Principal principal) {
    return ApiResponse.ok(
        collectedReview.confirmWorkspace(request, principal == null ? null : principal.getName()));
  }

  @GetMapping("/auction-lots/{id}/matching-context")
  public ApiResponse<MatchingContext> matchingContext(@PathVariable long id) {
    return ApiResponse.ok(workspace.context(id));
  }

  @PostMapping("/auction-lots/{id}/matching-context/confirm")
  public ApiResponse<MatchingWorkspaceConfirmation> confirmMatchingContext(
      @PathVariable long id,
      @Valid @RequestBody ConfirmMatchingWorkspace request,
      Principal principal) {
    return ApiResponse.ok(
        collectedReview.confirmWorkspace(
            id, request, principal == null ? null : principal.getName()));
  }

  @GetMapping("/auction-lots/{id}/follow-up")
  public ApiResponse<AuctionFollowUpResponse> getFollowUp(@PathVariable Long id) {
    return ApiResponse.ok(followUpService.getFollowUp(id));
  }

  @PostMapping("/auction-lots/{id}/follow-up")
  public ApiResponse<AuctionFollowUpResult> decideFollowUp(
      @PathVariable Long id, @Valid @RequestBody AuctionFollowUpCommand request) {
    return ApiResponse.ok(followUpService.decide(id, request));
  }

  @GetMapping("/auction-lots/{id}/arrivals")
  public ApiResponse<PageResponse<AuctionArrivalResponse>> getArrivals(
      @PathVariable Long id,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(followUpService.getArrivals(id, page, size));
  }

  @PostMapping("/auction-lots/{id}/arrivals")
  public ApiResponse<AuctionFollowUpResult> recordArrival(
      @PathVariable Long id, @Valid @RequestBody AuctionArrivalCommand request) {
    return ApiResponse.ok(followUpService.arrive(id, request));
  }

  @PostMapping("/auction-lots/{id}/arrivals/{arrivalId}/cancel")
  public ApiResponse<AuctionFollowUpResult> cancelArrival(
      @PathVariable Long id,
      @PathVariable Long arrivalId,
      @Valid @RequestBody CancelAuctionArrivalCommand request) {
    return ApiResponse.ok(followUpService.cancelArrival(id, arrivalId, request));
  }

  @GetMapping("/auction-lots")
  public ApiResponse<PageResponse<AuctionLotResponse>> getLots(
      @RequestParam(required = false) LocalDate from,
      @RequestParam(required = false) LocalDate to,
      @RequestParam(required = false) String market,
      @RequestParam(required = false) String variety,
      @RequestParam(required = false) String grade,
      @RequestParam(required = false) AuctionLotStatus status,
      @RequestParam(required = false) Boolean reviewOnly,
      @RequestParam(required = false) Boolean returnOnly,
      @RequestParam(required = false) Boolean waitingOnly,
      @RequestParam(required = false) String keyword,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(
        trackingService.getLots(
            from,
            to,
            market,
            variety,
            grade,
            status,
            reviewOnly,
            returnOnly,
            waitingOnly,
            keyword,
            page,
            size));
  }

  @GetMapping("/auction-lots/{id}")
  public ApiResponse<AuctionLotResponse> getLot(@PathVariable Long id) {
    return ApiResponse.ok(trackingService.getLot(id));
  }

  @GetMapping("/auction-lots/{id}/timeline")
  public ApiResponse<AuctionLotResponse> getTimeline(@PathVariable Long id) {
    return ApiResponse.ok(trackingService.getLot(id));
  }

  @GetMapping("/auction-tracking/summary")
  public ApiResponse<AuctionTrackingSummaryResponse> getSummary() {
    return ApiResponse.ok(trackingService.getSummary());
  }

  @PostMapping("/auction-lots/{id}/confirm-return")
  public ApiResponse<AuctionLotResponse> confirmReturn(
      @PathVariable Long id, @Valid @RequestBody AuctionLotReturnRequest request) {
    return ApiResponse.ok(trackingService.confirmReturn(id, request));
  }

  @PostMapping("/auction-lots/{id}/adjust-quantity")
  public ApiResponse<AuctionLotResponse> adjust(
      @PathVariable Long id, @Valid @RequestBody AuctionLotAdjustmentRequest request) {
    return ApiResponse.ok(trackingService.adjust(id, request));
  }

  @PostMapping("/auction-lots/{id}/results")
  public ApiResponse<AuctionLotResponse> addResult(
      @PathVariable Long id, @Valid @RequestBody RecordAuctionResultCommand request) {
    return ApiResponse.ok(trackingService.addResult(id, request));
  }

  @PostMapping("/auction-lots/{id}/results/{lineId}/confirm-failure")
  public ApiResponse<AuctionLotResponse> confirmInferredFailure(
      @PathVariable Long id,
      @PathVariable long lineId,
      @Valid @RequestBody AuctionFailureConfirmationRequest request,
      Principal principal) {
    return ApiResponse.ok(
        trackingService.confirmInferredFailure(
            id, lineId, request.quantity(), principal == null ? null : principal.getName()));
  }

  @Operation(
      description =
          "유찰 추정을 취소합니다. 그 회차에 출하 품목을 내지 않았거나 유찰이 아니었던 경우에 사용합니다. 추정 수량은 0이 되고 최초 추정량과 처리자는 보존합니다. "
              + "처리한 회차는 경매 이력에서 제외되며 이후 결과 대사나 유찰 추정으로 다시 생기지 않습니다.")
  @PostMapping("/auction-lots/{id}/results/{lineId}/dismiss-failure")
  public ApiResponse<AuctionLotResponse> dismissInferredFailure(
      @PathVariable Long id,
      @PathVariable long lineId,
      @Valid @RequestBody AuctionFailureDismissalRequest request,
      Principal principal) {
    return ApiResponse.ok(
        trackingService.dismissInferredFailure(
            id, lineId, request.quantity(), principal == null ? null : principal.getName()));
  }

  @PatchMapping("/auction-lots/{id}/status")
  public ApiResponse<AuctionLotResponse> changeStatus(
      @PathVariable Long id, @Valid @RequestBody AuctionLotStatusRequest request) {
    return ApiResponse.ok(trackingService.changeStatus(id, request));
  }
}
