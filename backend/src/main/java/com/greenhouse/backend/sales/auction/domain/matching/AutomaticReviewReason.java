package com.greenhouse.backend.sales.auction.domain.matching;

public enum AutomaticReviewReason {
  WEAK_VARIETY_AND_GRADE,
  MEMO_CONFLICTS_WITH_PRINTED_VARIETY,
  INHERITED_MEMO,
  MULTIPLE_LOTS,
  HISTORICAL_ALLOCATION,
  EARLIER_RESULT_REQUIRES_REVIEW
}
