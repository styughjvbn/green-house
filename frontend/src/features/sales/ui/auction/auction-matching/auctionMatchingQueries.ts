import { queryOptions } from "@tanstack/react-query";
import { requestApi } from "@/shared/api/client";
import type { components } from "@/shared/api/generated/openapi";
import { salesQueryKeys } from "../../../model/salesQueryKeys";

type Schemas = components["schemas"];
export type MatchingContext = Schemas["MatchingContext"];
export type MatchingLot = Schemas["MatchingLot"];
export type MatchingShipmentGroup = Schemas["MatchingShipmentGroup"];
export type MatchingAuctionGroup = Schemas["MatchingAuctionGroup"];
export type MatchingResult = Schemas["MatchingResult"];
export type MatchingConnection = Schemas["MatchingConnection"];

export const matchingContextOptions = (referenceId: number) =>
  queryOptions({
    queryKey: [...salesQueryKeys.auction.all, "matching-context", referenceId],
    queryFn: ({ signal }) =>
      requestApi<MatchingContext>(
        `/auction-lots/${referenceId}/matching-context`,
        { signal },
      ),
    refetchOnWindowFocus: false,
  });

export function confirmMatchingContext(
  referenceId: number,
  command: Schemas["ConfirmMatchingWorkspace"],
) {
  return requestApi<Schemas["MatchingWorkspaceConfirmation"]>(
    `/auction-lots/${referenceId}/matching-context/confirm`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(command),
    },
  );
}
