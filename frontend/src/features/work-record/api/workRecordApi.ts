import type { components } from "@/shared/api/generated/openapi";
import { fetchApi, requestApi } from "@/shared/api/client";
import type {
  House,
  OrchidGroup,
  WorkOperation,
  WorkOperationSummary,
  WorkOperationCancellationEligibility,
  WorkTargetPreview,
  WorkType,
} from "@/entities/farm/types";
import type { Page } from "@/shared/api/page";
import type {
  CompletedWorkOperationPayload,
  CreateWorkOperationPayload,
  InboundPottingCandidate,
  WorkDerivedGroupOption,
  WorkCollectionOption,
  WorkOperationDetail,
  WorkOperationGraph,
  WorkOperationGraphDetail,
  WorkTargetPreviewPayload,
  WorkCreationRequestKey,
} from "../model/types";
import type { WorkOperationRelationKind } from "../lib/workOperationRelations";
import { manualWorkTargetSource } from "../model/workTargetSource";

export function getWorkTypes(): Promise<WorkType[]> {
  return fetchApi<WorkType[]>("/work-types");
}

export function getWorkHouses(): Promise<House[]> {
  return fetchApi<House[]>("/houses");
}

export async function getWorkTargetGroupOptions(signal?: AbortSignal): Promise<{
  derivedGroups: WorkDerivedGroupOption[];
  collections: WorkCollectionOption[];
}> {
  const [derivedGroups, collections] = await Promise.all([
    fetchApi<WorkDerivedGroupOption[]>("/orchid-groups/derived-groups", {
      signal,
    }),
    fetchApi<WorkCollectionOption[]>("/orchid-group-collections", { signal }),
  ]);
  return {
    derivedGroups,
    collections: collections.filter(
      (collection) => collection.status === "ACTIVE",
    ),
  };
}

export function getDerivedWorkTargetMembers(
  groupKey: string,
  signal?: AbortSignal,
): Promise<OrchidGroup[]> {
  return fetchApi<OrchidGroup[]>(
    `/orchid-groups/derived-groups/${encodeURIComponent(groupKey)}/members`,
    { signal },
  );
}

export function getOrchidGroups(): Promise<OrchidGroup[]> {
  return fetchApi<OrchidGroup[]>("/orchid-groups");
}

export async function createCompletedWorkOperation(
  payload: CompletedWorkOperationPayload,
  key: WorkCreationRequestKey,
  workTypeName: string,
  title?: string | null,
): Promise<WorkOperation> {
  return requestWorkOperation<WorkOperation>(
    "/work-operations/record",
    "POST",
    {
      ...manualWorkTargetSource(payload.orchidGroupIds),
      workTypeId: payload.workTypeId,
      title: title?.trim() || `${workTypeName} 작업`,
      plannedStartDate: payload.workDate,
      details: {
        materialName: payload.materialName,
        dilutionRatio: payload.dilutionRatio,
        quantity: payload.quantity,
      },
      worker: payload.worker,
      memo: payload.memo,
    },
    key,
  );
}

export async function previewWorkOperationTargets(
  payload: WorkTargetPreviewPayload,
): Promise<WorkTargetPreview> {
  return requestWorkOperation<WorkTargetPreview>(
    "/work-operations/target-preview",
    "POST",
    payload,
  );
}

export async function createWorkOperationsBatch(
  payload: CreateWorkOperationPayload,
  key: WorkCreationRequestKey,
): Promise<WorkOperation[]> {
  return requestWorkOperation<WorkOperation[]>(
    "/work-operations/batch",
    "POST",
    { operation: payload },
    key,
  );
}

export function getInboundPottingCandidates(): Promise<
  InboundPottingCandidate[]
> {
  return fetchApi<InboundPottingCandidate[]>(
    "/work-operations/inbound-potting-candidates",
  );
}

export async function createInboundPottingPlansBatch(payload: {
  title: string;
  plannedStartDate: string;
  plannedEndDate: string | null;
  inboundRecordIds: number[];
  worker: string | null;
  memo: string | null;
}): Promise<WorkOperation[]> {
  return requestWorkOperation<WorkOperation[]>(
    "/work-operations/inbound-potting-plans/batch",
    "POST",
    { plan: payload },
  );
}

type WorkOperationQuery = {
  from?: string;
  to?: string;
  status?: WorkOperation["status"] | "";
  view?: "ALL" | "MANAGEMENT";
  sourceScopeType?: WorkOperation["sourceScopeType"];
  sourceScopeId?: number;
  keyword?: string;
  page?: number;
  size?: number;
};

export function getWorkOperations(
  filters: WorkOperationQuery = {},
  signal?: AbortSignal,
): Promise<Page<WorkOperationSummary>> {
  const params = new URLSearchParams();
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.status) params.set("status", filters.status);
  if (filters.view) params.set("view", filters.view);
  if (filters.sourceScopeType)
    params.set("sourceScopeType", filters.sourceScopeType);
  if (filters.sourceScopeId != null)
    params.set("sourceScopeId", String(filters.sourceScopeId));
  if (filters.keyword?.trim()) params.set("keyword", filters.keyword.trim());
  if (filters.page != null) params.set("page", String(filters.page));
  if (filters.size != null) params.set("size", String(filters.size));
  const query = params.toString();
  return fetchApi<Page<WorkOperationSummary>>(
    `/work-operations${query ? `?${query}` : ""}`,
    { signal },
  );
}

export function getWorkOperation(
  workOperationId: number,
): Promise<WorkOperation> {
  return fetchApi<WorkOperation>(`/work-operations/${workOperationId}`);
}

export function updateWorkOperationTitle(
  workOperationId: number,
  title: string,
): Promise<WorkOperation> {
  return requestWorkOperation<WorkOperation>(
    `/work-operations/${workOperationId}/title`,
    "PATCH",
    { title },
  );
}

export function getWorkOperationRelations(
  workOperationId: number,
  kind: WorkOperationRelationKind,
): Promise<WorkOperationSummary[]> {
  const params = new URLSearchParams({ kind });
  return fetchApi<WorkOperationSummary[]>(
    `/work-operations/${workOperationId}/relations?${params}`,
  );
}

export function getWorkOperationCancellationEligibility(
  workOperationId: number,
): Promise<WorkOperationCancellationEligibility> {
  return fetchApi<WorkOperationCancellationEligibility>(
    `/work-operations/${workOperationId}/cancel-eligibility`,
  );
}

export function cancelWorkOperation(
  workOperationId: number,
  payload: { idempotencyKey: string; reason: string },
): Promise<WorkOperation> {
  return requestWorkOperation<WorkOperation>(
    `/work-operations/${workOperationId}/cancel`,
    "POST",
    payload,
  );
}

export function getWorkOperationDetails(
  workOperationId: number,
): Promise<WorkOperationDetail> {
  return fetchApi<WorkOperationDetail>(
    `/work-operations/${workOperationId}/details`,
  );
}

export function getWorkOperationGraph(
  workOperationId: number,
  detail: WorkOperationGraphDetail,
  depth: number,
  maxNodes: number,
): Promise<WorkOperationGraph> {
  const params = new URLSearchParams({
    detail,
    depth: String(depth),
    maxNodes: String(maxNodes),
  });
  return fetchApi<WorkOperationGraph>(
    `/work-operations/${workOperationId}/graph?${params}`,
  );
}

export function getCalendarWorkOperations(
  filters: Omit<WorkOperationQuery, "page" | "size"> = {},
  signal?: AbortSignal,
): Promise<WorkOperationSummary[]> {
  const params = new URLSearchParams();
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.status) params.set("status", filters.status);
  if (filters.view) params.set("view", filters.view);
  return fetchApi<WorkOperationSummary[]>(
    `/work-operations/calendar?${params}`,
    { signal },
  );
}

export async function completeWorkOperation(
  workOperationId: number,
  completedDate: string,
): Promise<WorkOperation> {
  return requestWorkOperation<WorkOperation>(
    `/work-operations/${workOperationId}/complete`,
    "POST",
    { completedDate },
  );
}

export async function transitionWorkOperation(
  workOperationId: number,
  action: "start" | "pause" | "resume" | "end-remaining",
): Promise<WorkOperation> {
  return requestWorkOperation<WorkOperation>(
    `/work-operations/${workOperationId}/${action}`,
    "POST",
  );
}

export async function transitionWorkOperationTarget(
  workOperationId: number,
  targetId: number,
  action: "start" | "complete" | "skip",
  worker: string | null,
  resultDetails?: Record<string, unknown>,
  completedDate?: string,
): Promise<WorkOperation> {
  return requestWorkOperation<WorkOperation>(
    `/work-operations/${workOperationId}/targets/${targetId}/${action}`,
    "POST",
    { worker, resultDetails, completedDate },
  );
}

export async function executeStructureChangeWorkOperation(
  workOperationId: number,
  payload: StructureChangeExecutionPayload,
): Promise<WorkOperation> {
  return requestWorkOperation<WorkOperation>(
    `/work-operations/${workOperationId}/structure-change-executions`,
    "POST",
    payload,
  );
}

export type StructureChangeExecutionPayload = {
  idempotencyKey: string;
  completedDate: string;
  worker: string | null;
  memo: string | null;
  sources: {
    sourceOrchidGroupId: number;
    inputQuantity: number;
    releasedStartPosition: number | null;
    releasedEndPosition: number | null;
  }[];
  results: {
    bedZoneId: number;
    quantity: number;
    attributeSourceOrchidGroupId: number;
    potSize: string | null;
    ageYear: number | null;
    purpose: NonNullable<
      components["schemas"]["StructureChangeResultRequest"]["purpose"]
    >;
    placementType: null;
    trayCount: null;
    splitPlacementAllowed: false;
    startPosition: number;
    endPosition: number;
    memo: string | null;
  }[];
};

export type StructureChangeRecordPayload = {
  operation: CreateWorkOperationPayload;
  execution: StructureChangeExecutionPayload;
};

export function createStructureChangeRecords(
  records: StructureChangeRecordPayload[],
): Promise<WorkOperation[]> {
  return requestWorkOperation<WorkOperation[]>(
    "/work-operations/structure-change-records/batch",
    "POST",
    { records },
  );
}

export function createDiscardRecord(payload: {
  operation: CreateWorkOperationPayload;
  completedDate: string;
  worker: string | null;
  results: Array<{
    orchidGroupId: number;
    discardQuantity: number;
    reason: string | null;
  }>;
}): Promise<WorkOperation[]> {
  return requestWorkOperation<WorkOperation[]>(
    "/work-operations/discard-records",
    "POST",
    payload,
  );
}

export type InboundPottingExecutionPayload = {
  idempotencyKey: string;
  inboundRecordId: number;
  pottingDate: string;
  results: Array<{
    bedZoneId: number;
    quantity: number;
    potSize?: string;
    ageYear?: number;
    placementType?: string;
    trayCount?: number;
    splitPlacementAllowed: boolean;
    startPosition: number;
    endPosition: number;
    memo?: string;
  }>;
  worker?: string;
  memo?: string;
};

export function createInboundPottingRecord(payload: {
  plan: {
    title: string;
    plannedStartDate: string;
    plannedEndDate: string | null;
    inboundRecordIds: number[];
    worker: string | null;
    memo: string | null;
  };
  executions: InboundPottingExecutionPayload[];
}): Promise<WorkOperation[]> {
  return requestWorkOperation<WorkOperation[]>(
    "/work-operations/inbound-potting-records",
    "POST",
    payload,
  );
}

async function requestWorkOperation<T>(
  path: string,
  method: "POST" | "PATCH",
  payload?: unknown,
  creationKey?: WorkCreationRequestKey,
): Promise<T> {
  return requestApi<T>(
    path,
    {
      method,
      headers: {
        ...(payload ? { "Content-Type": "application/json" } : {}),
        ...(creationKey ? { "Idempotency-Key": creationKey } : {}),
      },
      body: payload ? JSON.stringify(payload) : undefined,
    },
    "작업을 처리하지 못했습니다.",
  );
}
