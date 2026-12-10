import { farmMutationQueryKeys } from "./farmMutationQueries";

/** Query keys shared by features that read farm placement and orchid groups. */
export const farmQueryKeys = {
  status: {
    all: ["farm-status"] as const,
    bedOrder: ["farm-status", "orchid-management-bed-order"] as const,
    viewports: ["farm-status", "orchid-management-viewport"] as const,
    viewport: (startBedId: number | null, bedCount: number) =>
      [
        "farm-status",
        "orchid-management-viewport",
        startBedId,
        bedCount,
      ] as const,
  },
  structure: {
    all: ["farm-structure"] as const,
    houses: ["farm-structure", "houses"] as const,
  },
  orchidGroups: {
    all: ["orchid-groups"] as const,
    detail: (orchidGroupId: number | null) =>
      ["orchid-groups", orchidGroupId] as const,
    stockCountContext: (orchidGroupId: number) =>
      ["orchid-groups", orchidGroupId, "stock-count-context"] as const,
    stockCounts: (orchidGroupId: number, page: number, size: number) =>
      ["orchid-groups", orchidGroupId, "stock-counts", page, size] as const,
  },
  workOperations: {
    all: farmMutationQueryKeys.workOperations,
    corrections: (workOperationId: number) =>
      [
        ...farmMutationQueryKeys.workOperations,
        workOperationId,
        "corrections",
      ] as const,
  },
};
