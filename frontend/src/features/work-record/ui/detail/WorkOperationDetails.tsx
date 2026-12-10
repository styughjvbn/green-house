import { groupResultCorrections } from "../../lib/workResultCorrections";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { WorkOperation } from "@/entities/farm/types";
import {
  getWorkRecordFieldLabel,
  isVisibleWorkRecordField,
} from "@/entities/farm/workTypes";
import { workOperationDetailsQueryOptions } from "../../model/workRecordQueryOptions";
import type { WorkOperationDetail } from "../../model/types";
import { operationStatusLabel } from "../common/workOperationLabels";
import { useAppEnvironment } from "@/shared/runtime/RuntimeContext";
import { WorkOperationFlowGraph } from "./WorkOperationFlowGraph";
import {
  ExecutionContent,
  formatDateTime,
  hasDisplayResult,
  resultTypeLabel,
} from "./WorkOperationExecutionContent";
import {
  EmptyText,
  ErrorMessage,
  LoadingMessage,
  SectionTitle,
} from "./WorkOperationDetailText";
import { TargetCompletionHistory, TargetsTab } from "./WorkOperationTargetsTab";

const DETAIL_LABELS: Record<string, string> = {
  actualQuantity: "실제 수량",
  ageYear: "년생",
  bottleCount: "병 수",
  createdCount: "생성된 난 묶음 수",
  dilutionRatio: "희석 배수",
  estimatedQuantity: "예상 수량",
  genus: "속명",
  growthStage: "생육 단계",
  inboundType: "입고 유형",
  materialName: "자재명",
  originalWorkOperationId: "원본 작업",
  placementType: "배치 규격",
  potSize: "화분 크기",
  pottingDueDate: "포트 예정일",
  quantity: "사용량",
  reason: "보정 사유",
  resultCount: "결과 난 묶음 수",
  rowCount: "생성 예정 건수",
  status: "상태",
  tempLocation: "임시 위치",
  trayCount: "판수",
  varietyName: "품종",
};

const HIDDEN_DETAIL_KEYS = new Set([
  "inboundRecordId",
  "orchidGroupId",
  "requestKey",
  "idempotencyKey",
]);

type DetailTab = "overview" | "execution" | "targets" | "graph";

const TABS: Array<{ id: DetailTab; label: string; developmentOnly?: boolean }> =
  [
    { id: "overview", label: "개요" },
    { id: "execution", label: "실행" },
    { id: "targets", label: "대상" },
    { id: "graph", label: "관계 그래프", developmentOnly: true },
  ];

export function WorkOperationDetails({
  operation,
  actionLoading,
  initialTab,
  onTargetAction,
  onExecuteTarget,
  onRequestTargetCompletion,
  onSelectOperation,
}: {
  operation: WorkOperation;
  actionLoading: boolean;
  initialTab: "overview" | "graph";
  onTargetAction: (
    targetId: number,
    action: "start" | "complete" | "skip",
  ) => void;
  onExecuteTarget?: (target: WorkOperation["targets"][number]) => void;
  onRequestTargetCompletion: (targetId: number) => void;
  onSelectOperation: (id: number) => void;
}) {
  const appEnvironment = useAppEnvironment();
  const graphEnabled = appEnvironment === "dev";
  const visibleTabs = TABS.filter(
    (tab) => !tab.developmentOnly || graphEnabled,
  );
  const [activeTab, setActiveTab] = useState<DetailTab>(() =>
    initialTab === "graph" && !graphEnabled ? "overview" : initialTab,
  );
  const detailQuery = useQuery({
    ...workOperationDetailsQueryOptions(operation.id),
    enabled: activeTab === "execution",
  });
  const detail = detailQuery.data ?? null;
  const detailError =
    detailQuery.error instanceof Error
      ? detailQuery.error.message
      : detailQuery.error
        ? "완료 상세를 불러오지 못했습니다."
        : null;
  const details =
    detail?.fields.filter((field) => !isHiddenDetailKey(field.key)) ??
    Object.entries(operation.details ?? {})
      .filter(
        ([key, value]) =>
          !isHiddenDetailKey(key) &&
          value !== null &&
          value !== undefined &&
          value !== "",
      )
      .map(([key, value]) => ({
        key,
        label: detailLabel(operation, key),
        value: formatDetailValue(value),
      }));

  return (
    <section className="mt-4 overflow-hidden rounded-md border border-border bg-background">
      <div
        aria-label="작업 상세 정보"
        className="flex border-b border-border bg-white px-2"
        role="tablist"
      >
        {visibleTabs.map((tab) => (
          <button
            aria-controls={`work-detail-${operation.id}-${tab.id}`}
            aria-selected={activeTab === tab.id}
            className={`border-b-2 px-4 py-3 text-sm font-bold transition-colors ${
              activeTab === tab.id
                ? "border-primary text-[#10783a]"
                : "border-transparent text-neutral hover:text-foreground-subtle"
            }`}
            id={`work-detail-tab-${operation.id}-${tab.id}`}
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            role="tab"
            type="button"
          >
            {tab.label}
            {tab.id === "targets" ? ` ${operation.targets.length}` : ""}
          </button>
        ))}
      </div>

      <div
        aria-labelledby={`work-detail-tab-${operation.id}-${activeTab}`}
        className="p-4"
        id={`work-detail-${operation.id}-${activeTab}`}
        role="tabpanel"
      >
        {activeTab === "overview" ? (
          <OverviewTab details={details} operation={operation} />
        ) : null}
        {activeTab === "execution" ? (
          <ExecutionTab
            actionLoading={actionLoading}
            detail={detail}
            error={detailError}
            loading={detailQuery.isPending}
            operation={operation}
          />
        ) : null}
        {activeTab === "targets" ? (
          <TargetsTab
            actionLoading={actionLoading}
            operation={operation}
            onExecuteTarget={onExecuteTarget}
            onRequestTargetCompletion={onRequestTargetCompletion}
            onTargetAction={onTargetAction}
          />
        ) : null}
        {activeTab === "graph" && graphEnabled ? (
          <WorkOperationFlowGraph
            workOperationId={operation.id}
            onSelectOperation={onSelectOperation}
          />
        ) : null}
      </div>
    </section>
  );
}

function OverviewTab({
  operation,
  details,
}: {
  operation: WorkOperation;
  details: Array<{ key: string; label: string; value: string }>;
}) {
  const orchidGroupCount = operation.targets.filter(
    (target) => target.targetReferenceType === "ORCHID_GROUP",
  ).length;
  const inboundCount = operation.targets.length - orchidGroupCount;
  const totalQuantity = operation.targets.reduce(
    (sum, target) => sum + target.quantitySnapshot,
    0,
  );
  const period = operation.plannedEndDate
    ? `${operation.plannedStartDate} ~ ${operation.plannedEndDate}`
    : operation.plannedStartDate;
  const commonItems = [
    { key: "workType", label: "작업 유형", value: operation.workType },
    {
      key: "status",
      label: "상태",
      value: operationStatusLabel(operation.status),
    },
    { key: "period", label: "계획 기간", value: period },
    ...(operation.actualStartAt
      ? [
          {
            key: "actualStartAt",
            label: "실제 시작",
            value: formatDateTime(operation.actualStartAt),
          },
        ]
      : []),
    ...(operation.actualEndAt
      ? [
          {
            key: "actualEndAt",
            label: "실제 완료",
            value: formatDateTime(operation.actualEndAt),
          },
        ]
      : []),
    ...(operation.worker
      ? [{ key: "worker", label: "작업자", value: operation.worker }]
      : []),
    ...(operation.memo
      ? [{ key: "memo", label: "메모", value: operation.memo }]
      : []),
  ];

  return (
    <div className="space-y-5">
      <div>
        <SectionTitle>작업 정보</SectionTitle>
        <DetailList items={commonItems} />
      </div>

      <div className="border-t border-border pt-4">
        <SectionTitle>작업별 정보</SectionTitle>
        {details.length > 0 ? (
          <DetailList items={details} />
        ) : (
          <EmptyText>추가로 입력된 작업 정보가 없습니다.</EmptyText>
        )}
      </div>

      <div className="border-t border-border pt-4">
        <SectionTitle>대상 및 진행 요약</SectionTitle>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <SummaryValue label="난 묶음" value={`${orchidGroupCount}개`} />
          <SummaryValue label="입고 대상" value={`${inboundCount}건`} />
          <SummaryValue label="계획 수량" value={`${totalQuantity}분`} />
          <SummaryValue
            label="진행률"
            value={`${operation.progress.progressPercent}%`}
          />
        </div>
        <ProgressSummary operation={operation} />
      </div>
    </div>
  );
}

function ExecutionTab({
  actionLoading,
  operation,
  detail,
  loading,
  error,
}: {
  actionLoading: boolean;
  operation: WorkOperation;
  detail: WorkOperationDetail | null;
  loading: boolean;
  error: string | null;
}) {
  const executions = detail?.executions.filter(hasDisplayResult) ?? [];
  const resultCorrections = groupResultCorrections(detail?.corrections ?? []);
  const dateCorrections = (detail?.corrections ?? []).filter(
    (event) =>
      event.beforeWorkDate &&
      event.afterWorkDate &&
      event.beforeWorkDate !== event.afterWorkDate,
  );

  if (loading) return <LoadingMessage />;
  if (error) return <ErrorMessage>{error}</ErrorMessage>;

  return (
    <div className="space-y-5">
      <div>
        <SectionTitle>
          {executions.length > 0 ? "실행 회차" : "완료 기록"}
        </SectionTitle>
        {dateCorrections.map((event) => (
          <p key={event.id} className="mt-2 text-xs text-[#85550e]">
            작업일 {event.beforeWorkDate} → {event.afterWorkDate} ·{" "}
            {event.reason}
            {event.worker ? ` · ${event.worker}` : ""} ·{" "}
            {formatDateTime(event.createdAt ?? "")}
            {event.memo ? ` · ${event.memo}` : ""}
          </p>
        ))}
        {executions.length > 0 ? (
          <ol className="mt-3 space-y-2">
            {executions.map((execution, index) => (
              <li
                className="rounded-md border border-border bg-white p-3"
                key={execution.id}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-bold text-foreground-subtle">
                    {index + 1}회차 · {resultTypeLabel(execution.resultType)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(execution.appliedAt)}
                    {execution.worker ? ` · ${execution.worker}` : ""}
                  </p>
                </div>
                <ExecutionContent
                  operation={operation}
                  actionLoading={actionLoading}
                  execution={execution}
                  resultCorrections={resultCorrections}
                  quantityCorrections={(detail?.corrections ?? []).flatMap(
                    (event) =>
                      (event.quantityBalances ?? [])
                        .filter(
                          (change) =>
                            change.after?.executionId === execution.id,
                        )
                        .map((change) => ({ event, change })),
                  )}
                />
              </li>
            ))}
          </ol>
        ) : (
          <TargetCompletionHistory operation={operation} />
        )}
      </div>
    </div>
  );
}

function DetailList({
  items,
}: {
  items: Array<{ key: string; label: string; value: string }>;
}) {
  return (
    <dl className="mt-3 grid gap-x-5 gap-y-3 sm:grid-cols-2">
      {items.map((item) => (
        <div className="min-w-0" key={item.key}>
          <dt className="text-xs font-semibold text-muted-foreground">
            {item.label}
          </dt>
          <dd className="mt-1 text-sm font-semibold break-words whitespace-pre-wrap text-[#26352b]">
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function SummaryValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-white p-3 ring-1 ring-border">
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-bold text-[#26352b]">{value}</p>
    </div>
  );
}

function ProgressSummary({ operation }: { operation: WorkOperation }) {
  return (
    <div className="mt-3 rounded-md bg-neutral-soft p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-foreground-subtle">
        <span>
          완료 {operation.progress.completed} · 진행{" "}
          {operation.progress.inProgress}
          {operation.progress.partial > 0
            ? ` · 부분 ${operation.progress.partial}`
            : ""}
          {` · 대기 ${operation.progress.pending}`}
          {operation.progress.skipped > 0
            ? ` · 건너뜀 ${operation.progress.skipped}`
            : ""}
          {operation.progress.failed > 0
            ? ` · 실패 ${operation.progress.failed}`
            : ""}
        </span>
        <span>{operation.progress.progressPercent}%</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-border">
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${operation.progress.progressPercent}%` }}
        />
      </div>
    </div>
  );
}

function isHiddenDetailKey(key: string) {
  return (
    HIDDEN_DETAIL_KEYS.has(key) ||
    key === "migrationSource" ||
    key.startsWith("legacy")
  );
}

function detailLabel(operation: WorkOperation, key: string) {
  if (
    key === "materialName" &&
    isVisibleWorkRecordField(operation.workTypeTemplate, "materialName")
  ) {
    return getWorkRecordFieldLabel(operation.workTypeTemplate, "materialName");
  }
  if (
    key === "dilutionRatio" &&
    isVisibleWorkRecordField(operation.workTypeTemplate, "dilutionRatio")
  ) {
    return getWorkRecordFieldLabel(operation.workTypeTemplate, "dilutionRatio");
  }
  if (
    key === "quantity" &&
    isVisibleWorkRecordField(operation.workTypeTemplate, "quantity")
  ) {
    return getWorkRecordFieldLabel(operation.workTypeTemplate, "quantity");
  }
  return DETAIL_LABELS[key] ?? key;
}

function formatDetailValue(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map(formatDetailValue).join(", ");
  }
  if (typeof value === "object" && value !== null) {
    return Object.entries(value)
      .map(
        ([key, nestedValue]) =>
          `${DETAIL_LABELS[key] ?? key}: ${formatDetailValue(nestedValue)}`,
      )
      .join(" / ");
  }
  if (typeof value === "boolean") {
    return value ? "예" : "아니오";
  }
  return String(value);
}
