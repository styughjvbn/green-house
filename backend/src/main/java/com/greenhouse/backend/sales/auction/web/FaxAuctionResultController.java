package com.greenhouse.backend.sales.auction.web;

import com.greenhouse.backend.common.api.ApiResponse;
import com.greenhouse.backend.common.api.ErrorResponse;
import com.greenhouse.backend.common.api.PageRequests;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionAutoMatchService;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionAutoMatchService.AutoMatchPreview;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionAutoMatchService.AutoMatchResult;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReadService;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReadService.FaxAuctionResultGroupPage;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReadService.FaxAuctionResultRow;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReadService.FaxOriginalPage;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReadService.FaxResultPage;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReadService.ReviewStatus;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReviewService;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReviewService.CollectedAuctionResultDetail;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReviewService.ConfirmCollectedAuctionResult;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReviewService.CorrectCollectedAuctionResult;
import com.greenhouse.backend.sales.auction.application.EumseongRoundFailureService;
import com.greenhouse.backend.sales.auction.application.EumseongRoundFailureService.EumseongRoundFailurePreview;
import com.greenhouse.backend.sales.auction.application.EumseongRoundFailureService.EumseongRoundFailureRegistration;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import java.security.Principal;
import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auction-results")
@RequiredArgsConstructor
public class FaxAuctionResultController {

  private final CollectedAuctionReadService source;
  private final CollectedAuctionReviewService review;
  private final CollectedAuctionAutoMatchService autoMatch;
  private final EumseongRoundFailureService roundFailures;

  @GetMapping("/groups")
  public ApiResponse<FaxAuctionResultGroupPage> groups(
      @RequestParam(required = false) LocalDate from,
      @RequestParam(required = false) LocalDate to,
      @RequestParam(required = false) String market,
      @RequestParam(required = false) String auctionNumber,
      @RequestParam(defaultValue = "false") boolean reviewOnly,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    PageRequests.validate(page, size);
    if (from != null && to != null && from.isAfter(to)) {
      throw new IllegalArgumentException("종료일은 시작일 이후여야 합니다.");
    }
    return ApiResponse.ok(
        source.groups(from, to, clean(market), clean(auctionNumber), reviewOnly, page, size));
  }

  @GetMapping("/rows")
  public ApiResponse<FaxResultPage<FaxAuctionResultRow>> rows(
      @RequestParam(required = false) LocalDate auctionDate,
      @RequestParam(required = false) String market,
      @RequestParam(required = false) String auctionNumber,
      @RequestParam(required = false) ReviewStatus status,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "30") int size) {
    PageRequests.validate(page, size);
    return ApiResponse.ok(
        source.rows(auctionDate, clean(market), clean(auctionNumber), status, page, size));
  }

  @GetMapping("/{id}")
  public ApiResponse<CollectedAuctionResultDetail> detail(@PathVariable long id) {
    source.requireReviewEnabled();
    return ApiResponse.ok(review.detail(id));
  }

  @GetMapping("/{id}/source-image")
  @io.swagger.v3.oas.annotations.responses.ApiResponse(
      responseCode = "200",
      useReturnTypeSchema = true)
  @io.swagger.v3.oas.annotations.responses.ApiResponse(
      responseCode = "404",
      description = "팩스 원본 사진을 열 수 없음",
      content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
  public ResponseEntity<ApiResponse<FaxOriginalPage>> sourceImage(
      @PathVariable long id, @RequestParam(required = false) Integer page) {
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(ApiResponse.ok(source.originalPage(id, page)));
  }

  @GetMapping("/auto-match/preview")
  public ApiResponse<AutoMatchPreview> previewAutomaticMatching() {
    source.requireReviewEnabled();
    return ApiResponse.ok(autoMatch.preview());
  }

  @PostMapping("/auto-match")
  public ApiResponse<AutoMatchResult> autoMatch(
      @RequestParam(required = false) Long rulesVersion, Principal principal) {
    source.requireReviewEnabled();
    return ApiResponse.ok(
        autoMatch.autoMatch(principal == null ? null : principal.getName(), rulesVersion));
  }

  @GetMapping("/eumseong-round-failures")
  public ApiResponse<EumseongRoundFailurePreview> previewEumseongRoundFailures(
      @RequestParam LocalDate auctionDate) {
    source.requireReviewEnabled();
    return ApiResponse.ok(roundFailures.preview(auctionDate));
  }

  @PostMapping("/eumseong-round-failures")
  public ApiResponse<EumseongRoundFailureRegistration> registerEumseongRoundFailures(
      @RequestParam LocalDate auctionDate, @RequestParam String revision) {
    source.requireReviewEnabled();
    return ApiResponse.ok(roundFailures.register(auctionDate, revision));
  }

  @PostMapping("/{id}/corrections")
  public ApiResponse<CollectedAuctionResultDetail> correct(
      @PathVariable long id,
      @Valid @RequestBody CorrectCollectedAuctionResult request,
      Principal principal) {
    source.requireReviewEnabled();
    return ApiResponse.ok(
        review.correct(id, request, principal == null ? null : principal.getName()));
  }

  @PostMapping("/{id}/confirm")
  public ApiResponse<CollectedAuctionResultDetail> confirm(
      @PathVariable long id,
      @Valid @RequestBody ConfirmCollectedAuctionResult request,
      Principal principal) {
    source.requireReviewEnabled();
    return ApiResponse.ok(
        review.confirm(id, request, principal == null ? null : principal.getName()));
  }

  private static String clean(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }
}
