import { queryOptions } from "@tanstack/react-query";
import { requestApi } from "@/shared/api/client";
import type { components } from "@/shared/api/generated/openapi";
import { salesQueryKeys } from "../../../model/salesQueryKeys";

type Schemas = components["schemas"];
export type MatchingLot = Schemas["MatchingLot"];
export type MatchingShipmentGroup = Schemas["MatchingShipmentGroup"];
export type MatchingAuctionGroup = Schemas["MatchingAuctionGroup"];
export type MatchingResult = Schemas["MatchingResult"];
export type MatchingConnection = Schemas["MatchingRelation"];
export type FocusedItem = { type: "lot" | "result"; id: number };

const rootKey = [...salesQueryKeys.auction.all, "matching"] as const;

export function matchingEntryOptions(entry: FocusedItem) {
  const params = new URLSearchParams({ [`${entry.type}Id`]: String(entry.id) });
  return queryOptions({
    queryKey: [...rootKey, "entry", entry.type, entry.id],
    queryFn: ({ signal }) =>
      requestApi<Schemas["MatchingEntry"]>(
        `/auction-matching/entry?${params}`,
        { signal },
      ),
  });
}

export type MatchingSide = "lot" | "result";
export type BatchCursor = {
  anchor: string;
  direction: "INITIAL" | "BEFORE" | "AFTER";
};
export type MatchingBatch<Side extends MatchingSide> = Side extends "lot"
  ? Schemas["MatchingShipmentBatch"]
  : Schemas["MatchingAuctionBatch"];

export function shipmentKey(date: string, shipmentId: string | number) {
  return `${date}/${String(shipmentId).padStart(19, "0")}`;
}

export function resultKey(date: string, round?: string | null) {
  return `${date}/${round ?? ""}`;
}

export function batchGroups(
  side: MatchingSide,
  batch?: MatchingBatch<MatchingSide>,
) {
  if (!batch) return [];
  if (side === "lot")
    return ((batch as MatchingBatch<"lot">).shipmentGroups ?? []).map((group) =>
      shipmentKey(group.shipmentDate ?? "", group.shipmentId ?? 0),
    );
  return ((batch as MatchingBatch<"result">).auctionGroups ?? []).map((group) =>
    resultKey(group.auctionDate ?? "", group.round),
  );
}

export function fetchMatchingBatch<Side extends MatchingSide>(
  side: Side,
  marketId: number,
  cursor: BatchCursor,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ marketId: String(marketId), ...cursor });
  const path = side === "lot" ? "shipments" : "results";
  return requestApi<MatchingBatch<Side>>(
    `/auction-matching/${path}?${params}`,
    { signal },
  );
}

export const batchKey = (
  side: MatchingSide,
  marketId: number,
  anchor: string,
) => [...rootKey, side, marketId, anchor] as const;

export function matchingBatchOptions<Side extends MatchingSide>(
  side: Side,
  marketId: number,
  anchor: string,
) {
  return queryOptions({
    queryKey: [...batchKey(side, marketId, anchor), "anchor"],
    queryFn: ({ signal }) =>
      fetchMatchingBatch(
        side,
        marketId,
        { anchor, direction: "INITIAL" },
        signal,
      ),
    staleTime: 60_000,
    gcTime: 15 * 60_000,
  });
}

export function matchingSelectionCheckOptions(
  lotId: number | null,
  resultIds: number[],
) {
  const ids = [...resultIds].sort((left, right) => left - right);
  return queryOptions({
    queryKey: [...rootKey, "check", lotId, ids] as const,
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ lotId: String(lotId) });
      for (const id of ids) params.append("resultIds", String(id));
      return requestApi<Schemas["MatchingSelectionCheck"]>(
        `/auction-matching/check?${params}`,
        { signal },
      );
    },
    enabled: lotId != null && ids.length > 0,
  });
}

export function confirmMatchingContext(
  command: Schemas["ConfirmMatchingWorkspace"],
) {
  return requestApi<Schemas["MatchingWorkspaceConfirmation"]>(
    "/auction-matching/confirm",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(command),
    },
  );
}
