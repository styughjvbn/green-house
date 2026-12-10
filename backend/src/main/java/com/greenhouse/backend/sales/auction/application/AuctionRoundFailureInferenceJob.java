package com.greenhouse.backend.sales.auction.application;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;

@Slf4j
@RequiredArgsConstructor
class AuctionRoundFailureInferenceJob {

  private final AuctionRoundFailureInferenceService inference;
  private final AuctionMatchingRulesService rules;

  @Scheduled(
      cron = "${sales.auction.round-failure.cron:0 0 7 * * *}",
      zone = "Asia/Seoul",
      scheduler = "auctionRoundFailureScheduler")
  public void infer() {
    int inferred = 0;
    // Matching and inference share the round limit, so a lot leaves both at the same round.
    for (var round : inference.pendingRounds(rules.current().maxRounds())) {
      if (Thread.currentThread().isInterrupted()) return;
      try {
        inferred += inference.infer(round);
      } catch (RuntimeException exception) {
        // Each round commits separately; the next run retries the failed round.
        log.warn(
            "유찰 추정 실패 partnerId={} date={}: {}",
            round.partnerId(),
            round.auctionDate(),
            exception.getMessage());
      }
    }
    if (inferred > 0) log.info("유찰 추정 등록 lots={}", inferred);
  }
}
