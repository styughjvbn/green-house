import { farmMutationQueryKeys } from "@/entities/farm/model/farmMutationQueries";
import type {
  InboundFilterState,
  MaterialFilterState,
  VarietyFilterState,
} from "./types";

export const inventoryQueryKeys = {
  all: farmMutationQueryKeys.inventory,
  materials: {
    all: ["inventory", "materials"] as const,
    page: (filters: MaterialFilterState, page: number, size: number) =>
      ["inventory", "materials", filters, page, size] as const,
  },
  varieties: {
    all: farmMutationQueryKeys.inventoryVarieties,
    page: (filters: VarietyFilterState, page: number, size: number) =>
      ["inventory", "varieties", filters, page, size] as const,
    lookup: ["inventory", "varieties", "lookup"] as const,
    groups: (varietyId: number) =>
      ["inventory", "varieties", "groups", varietyId] as const,
  },
  inbound: {
    all: farmMutationQueryKeys.inboundRecords,
    record: (inboundRecordId: number) =>
      [
        ...farmMutationQueryKeys.inboundRecords,
        "record",
        inboundRecordId,
      ] as const,
    page: (filters: InboundFilterState, page: number, size: number) =>
      [...farmMutationQueryKeys.inboundRecords, filters, page, size] as const,
  },
  houses: farmMutationQueryKeys.inventoryHouses,
};
