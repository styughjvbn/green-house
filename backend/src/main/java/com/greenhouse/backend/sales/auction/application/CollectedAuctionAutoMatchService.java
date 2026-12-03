package com.greenhouse.backend.sales.auction.application;

import com.greenhouse.backend.common.exception.ConflictException;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class CollectedAuctionAutoMatchService {

  private final CollectedAuctionReviewService review;
  private final CollectedAuctionResultRepository collected;

  public record AutoMatchResult(
      int confirmedCount, long remainingCount, boolean searchLimitReached) {}

  public AutoMatchResult autoMatch(String actor) {
    var plan = review.planAutomaticMatches();
    int confirmed = 0;
    for (var match : plan.matches()) {
      try {
        if (review.confirmAutomaticMatch(match, actor)) confirmed++;
      } catch (ConflictException e) {
        if (!"COLLECTED_RESULT_CAPACITY_CHANGED".equals(e.getCode())
            && !"COLLECTED_RESULT_CHANGED".equals(e.getCode())) throw e;
        // Each row is in its own transaction. Keep other recommendations eligible for saving.
      }
    }
    return new AutoMatchResult(confirmed, collected.countUnconfirmed(), plan.searchLimitReached());
  }
}
