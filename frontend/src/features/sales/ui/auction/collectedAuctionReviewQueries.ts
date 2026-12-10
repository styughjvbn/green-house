import { queryOptions } from "@tanstack/react-query";
import { requestApi } from "@/shared/api/client";
import type { components } from "@/shared/api/generated/openapi";

import { salesQueryKeys } from "@/features/sales/model/salesQueryKeys";
export type CollectedAuctionReviewDetail =
  components["schemas"]["CollectedAuctionResultDetail"];
export type CollectedAuctionConfirmation =
  components["schemas"]["ConfirmCollectedAuctionResult"];

export function collectedAuctionReviewOptions(resultId?: number | null) {
  return queryOptions({
    queryKey: salesQueryKeys.collectedResults.review(resultId),
    queryFn: ({ signal }) =>
      requestApi<CollectedAuctionReviewDetail>(`/auction-results/${resultId}`, {
        signal,
      }),
    enabled: resultId != null,
    refetchInterval: 30_000,
  });
}

export function confirmCollectedAuctionResult(
  resultId: number,
  confirmation: CollectedAuctionConfirmation,
) {
  return requestApi<CollectedAuctionReviewDetail>(
    `/auction-results/${resultId}/confirm`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(confirmation),
    },
  );
}
