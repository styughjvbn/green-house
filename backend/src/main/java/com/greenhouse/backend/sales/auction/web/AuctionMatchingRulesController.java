package com.greenhouse.backend.sales.auction.web;

import com.greenhouse.backend.common.api.ApiResponse;
import com.greenhouse.backend.sales.auction.application.AuctionMatchingRulesService;
import com.greenhouse.backend.sales.auction.application.AuctionMatchingRulesService.UpdateRules;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionMatchingRules;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auction-matching-rules")
@RequiredArgsConstructor
public class AuctionMatchingRulesController {
  private final AuctionMatchingRulesService rules;

  @GetMapping
  public ApiResponse<AuctionMatchingRules> getAuctionMatchingRules() {
    return ApiResponse.ok(rules.current());
  }

  @PutMapping
  public ApiResponse<AuctionMatchingRules> updateAuctionMatchingRules(
      @Valid @RequestBody UpdateRules request) {
    return ApiResponse.ok(rules.update(request));
  }
}
