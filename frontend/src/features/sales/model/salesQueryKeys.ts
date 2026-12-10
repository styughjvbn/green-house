import type { QueryClient } from "@tanstack/react-query";
import type { PaymentTargetType } from "@/entities/farm/types";
import type {
  AuctionFilterState,
  BusinessPartnerFilterState,
  SalesFilterState,
} from "./types";

export const salesQueryKeys = {
  all: ["sales"] as const,
  slips: {
    all: ["sales", "slips"] as const,
    pages: ["sales", "slips", "pages"] as const,
    page: (filters: SalesFilterState, page: number, size: number) =>
      ["sales", "slips", "pages", filters, page, size] as const,
    changes: (id: number, page: number) =>
      ["sales", "slips", "changes", id, page, 10] as const,
    detail: (salesSlipId: number) =>
      ["sales", "slips", "detail", salesSlipId] as const,
    returnArrivals: (id: number, page: number) =>
      ["sales", "slips", "returnArrivals", id, page, 10] as const,
    photoInfo: (salesSlipId: number) =>
      ["sales", "slipPhotoInfo", salesSlipId] as const,
    photo: (salesSlipId: number) =>
      ["sales", "slipPhoto", salesSlipId] as const,
    readingProgress: (sessionId?: string, requestId?: string) =>
      ["sales", "photoReadingProgress", sessionId, requestId] as const,
    recordedVarieties: (keyword: string, size: number) =>
      ["sales", "recordVarieties", keyword, size] as const,
    orchidGroupOptions: ["sales", "orchid-group-options"] as const,
    orchidGroupOptionsFor: (keyword: string) =>
      ["sales", "orchid-group-options", keyword] as const,
  },
  returns: {
    houses: ["sales", "auctionReturnHouses"] as const,
    varieties: ["sales", "auctionReturnVarieties"] as const,
  },
  partners: {
    all: ["sales", "businessPartners"] as const,
    pages: ["sales", "businessPartners", "pages"] as const,
    page: (filters: BusinessPartnerFilterState, page: number, size: number) =>
      ["sales", "businessPartners", "pages", filters, page, size] as const,
    options: (
      keyword: string,
      page: number,
      auctionHouse?: boolean,
      active?: boolean,
    ) =>
      [
        "sales",
        "businessPartners",
        "options",
        keyword,
        page,
        auctionHouse,
        active,
      ] as const,
    searchOptions: (
      keyword: string,
      auctionHouse?: boolean,
      active?: boolean,
    ) =>
      [
        "sales",
        "businessPartners",
        "options",
        "search",
        keyword,
        auctionHouse,
        active,
      ] as const,
    option: (id: number) =>
      ["sales", "businessPartners", "option", id] as const,
  },
  payments: {
    balances: ["sales", "paymentBalance"] as const,
    events: ["sales", "paymentEvents"] as const,
    allocationWorkspace: ["sales", "allocationWorkspace"] as const,
    allocationWorkspaceOf: (partnerId: number) =>
      ["sales", "allocationWorkspace", partnerId] as const,
    allocationSources: (partnerId: number, page: number) =>
      ["sales", "allocationWorkspace", partnerId, "sources", page, 10] as const,
    allocationReceipt: (partnerId: number, receiptId: number | null) =>
      [
        "sales",
        "allocationWorkspace",
        partnerId,
        "receipt",
        receiptId,
      ] as const,
    receiptAllocations: (
      partnerId: number,
      receiptId: number | null,
      page: number,
    ) =>
      [
        "sales",
        "allocationWorkspace",
        partnerId,
        "allocations",
        receiptId,
        page,
        10,
      ] as const,
    allocationMetadata: (partnerId: number) =>
      ["sales", "allocationWorkspace", partnerId, "metadata"] as const,
    allocationTargets: (
      partnerId: number,
      targetType: string,
      keyword: string,
      page: number,
    ) =>
      [
        "sales",
        "allocationWorkspace",
        partnerId,
        "targets",
        targetType,
        keyword,
        page,
        10,
      ] as const,
    unassigned: (partnerId: number) =>
      ["sales", "unassignedReceipts", partnerId] as const,
    unassignedPage: (partnerId: number, page: number) =>
      ["sales", "unassignedReceipts", partnerId, page, 10] as const,
    balance: (partnerId: number) =>
      ["sales", "paymentBalance", partnerId] as const,
    target: (targetType: PaymentTargetType, targetId: number) =>
      ["sales", "paymentEvents", targetType, targetId] as const,
    historyPage: (
      targetType: PaymentTargetType,
      targetId: number,
      page: number,
      size: number,
    ) =>
      [
        "sales",
        "paymentEvents",
        targetType,
        targetId,
        "TARGET_HISTORY",
        page,
        size,
      ] as const,
  },
  auction: {
    all: ["sales", "auctionTracking"] as const,
    lots: (filters: AuctionFilterState, page: number, size: number) =>
      ["sales", "auctionTracking", "lots", filters, page, size] as const,
    summary: ["sales", "auctionTracking", "summary"] as const,
    lot: (id: number) => ["sales", "auctionTracking", "lot", id] as const,
    followUp: (id: number) =>
      ["sales", "auctionTracking", "followUp", id] as const,
    arrivals: (id: number, page: number) =>
      ["sales", "auctionTracking", "arrivals", id, page, 10] as const,
    proceedsPages: ["sales", "auctionProceeds", "pages"] as const,
    proceedsPage: (page: number, size: number) =>
      ["sales", "auctionProceeds", "pages", page, size] as const,
    proceedsDetails: ["sales", "auctionProceeds", "detail"] as const,
    proceedsDetail: (id: number) =>
      ["sales", "auctionProceeds", "detail", id] as const,
  },
  collectedResults: {
    groups: ["sales", "fax-auction-result-groups"] as const,
    groupPage: (query: string) =>
      ["sales", "fax-auction-result-groups", query] as const,
    rows: ["sales", "fax-auction-result-rows"] as const,
    rowPage: (groupKey: string | undefined, query: string) =>
      ["sales", "fax-auction-result-rows", groupKey, query] as const,
    reviews: ["sales", "collected-auction-review"] as const,
    review: (resultId?: number | null) =>
      ["sales", "collected-auction-review", resultId] as const,
    matchPreview: ["sales", "collected-auction-match-preview"] as const,
    sourcePage: (resultId: number | null | undefined, page: number) =>
      ["sales", "fax-original-page", resultId, page] as const,
  },
};

/** Refresh collected auction reviews after matching rules or results change. */
export function invalidateCollectedAuctionReviews(client: QueryClient) {
  return Promise.all([
    client.invalidateQueries({
      queryKey: salesQueryKeys.collectedResults.matchPreview,
    }),
    client.invalidateQueries({
      queryKey: salesQueryKeys.collectedResults.reviews,
    }),
  ]);
}
