import type { QueryClient } from "@tanstack/react-query";

/**
 * Roots of feature query keys that other features invalidate after a farm
 * change. Feature key factories derive from these so both sides stay in sync.
 */
export const farmMutationQueryKeys = {
  workOperations: ["workRecords", "operations"] as const,
  workReferenceHouses: ["workRecords", "references", "houses"] as const,
  inventory: ["inventory"] as const,
  inboundRecords: ["inventory", "inbound"] as const,
  inventoryHouses: ["inventory", "houses"] as const,
  inventoryVarieties: ["inventory", "varieties"] as const,
};

export function invalidateWorkAndInboundQueries(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({
      queryKey: farmMutationQueryKeys.workOperations,
    }),
    queryClient.invalidateQueries({
      queryKey: farmMutationQueryKeys.inboundRecords,
    }),
  ]);
}
