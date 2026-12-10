import type { WorkOperation } from "@/entities/farm/types";
import { workOperationScopeLabel } from "../../lib/workOperationDisplay";
import { getWorkExecutionKind } from "../../model/work-types/workTypeDefinition";
import { targetStatusLabel } from "../common/workOperationLabels";
import { formatDateTime } from "./WorkOperationExecutionContent";
import { EmptyText, SectionTitle } from "./WorkOperationDetailText";

export function TargetCompletionHistory({
  operation,
}: {
  operation: WorkOperation;
}) {
  const completedTargets = operation.targets.filter(
    (target) =>
      target.completedAt != null ||
      target.executionStatus === "SKIPPED" ||
      target.executionStatus === "CANCELED",
  );

  if (completedTargets.length === 0) {
    if (operation.actualEndAt) {
      return (
        <p className="mt-3 rounded-md border border-border bg-white p-3 text-sm text-foreground-subtle">
          전체 작업 완료 · {formatDateTime(operation.actualEndAt)}
        </p>
      );
    }
    return <EmptyText>아직 기록된 실행 또는 완료 내역이 없습니다.</EmptyText>;
  }

  return (
    <ol className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-1">
      {completedTargets.map((target) => (
        <li
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-white p-3"
          key={targetKey(target)}
        >
          <div>
            <p className="text-sm font-bold text-[#26352b]">
              {targetTitle(target)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {target.completedAt
                ? `${formatDateTime(target.completedAt)} 완료`
                : targetStatusLabel(target.executionStatus)}
              {target.worker ? ` · ${target.worker}` : ""}
            </p>
          </div>
          <span className="rounded-full bg-border-subtle px-2 py-1 text-xs font-semibold text-[#526057]">
            {targetStatusLabel(target.executionStatus)}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function TargetsTab({
  operation,
  actionLoading,
  onTargetAction,
  onExecuteTarget,
  onRequestTargetCompletion,
}: {
  operation: WorkOperation;
  actionLoading: boolean;
  onTargetAction: (
    targetId: number,
    action: "start" | "complete" | "skip",
  ) => void;
  onExecuteTarget?: (target: WorkOperation["targets"][number]) => void;
  onRequestTargetCompletion: (targetId: number) => void;
}) {
  const executionKind = getWorkExecutionKind(operation.workTypeWorkflow);
  const structureChange =
    executionKind === "STRUCTURE_CHANGE" || executionKind === "MOVEMENT";
  const potting = executionKind === "POTTING";

  return (
    <div>
      <SectionTitle>대상 선택</SectionTitle>
      <dl className="mt-3 grid gap-3 rounded-md border border-border bg-white p-3 sm:grid-cols-2">
        <div>
          <dt className="text-xs font-semibold text-muted-foreground">
            선택 방식
          </dt>
          <dd className="mt-1 text-sm font-bold text-[#26352b]">
            {workOperationScopeLabel(operation)}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-muted-foreground">
            포함 대상
          </dt>
          <dd className="mt-1 text-sm font-bold text-[#26352b]">
            {operation.targets.length}건
          </dd>
        </div>
      </dl>

      <div className="mt-5 flex items-center justify-between gap-3">
        <SectionTitle>포함된 난 묶음</SectionTitle>
        <span className="text-xs font-semibold text-muted-foreground">
          총 {operation.targets.length}건
        </span>
      </div>
      {operation.targets.length > 0 ? (
        <div className="mt-3 max-h-96 overflow-y-auto rounded-md border border-border bg-white">
          {operation.targets.map((target) => {
            const opensDedicatedExecution =
              target.availableActions.includes("EXECUTE") &&
              !structureChange &&
              !potting;
            const canComplete = target.availableActions.includes("COMPLETE");
            return (
              <div
                className="flex flex-wrap items-center gap-2 border-b border-border-subtle px-3 py-3 last:border-b-0"
                key={targetKey(target)}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[#26352b]">
                    {targetTitle(target)}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {targetLocation(target)} · 계획 {target.quantitySnapshot}분
                    {target.processedQuantity > 0
                      ? ` · 작업 ${target.processedQuantity}분 · 잔여 ${target.remainingQuantity}분`
                      : ""}
                    {target.completedAt
                      ? ` · 완료 ${formatDateTime(target.completedAt)}`
                      : ""}
                  </p>
                </div>
                <span className="rounded-full bg-border-subtle px-2 py-1 text-xs font-semibold text-[#526057]">
                  {targetStatusLabel(target.executionStatus)}
                </span>
                {target.id != null &&
                target.availableActions.includes("START") ? (
                  <TargetAction
                    label="시작"
                    disabled={actionLoading}
                    onClick={() => onTargetAction(target.id!, "start")}
                  />
                ) : null}
                {target.id != null &&
                (canComplete || opensDedicatedExecution) ? (
                  <TargetAction
                    primary
                    label={opensDedicatedExecution ? "결과 입력" : "완료"}
                    disabled={
                      actionLoading ||
                      (opensDedicatedExecution && !onExecuteTarget)
                    }
                    onClick={() => {
                      if (opensDedicatedExecution) {
                        onExecuteTarget?.(target);
                      } else {
                        onRequestTargetCompletion(target.id!);
                      }
                    }}
                  />
                ) : null}
                {target.id != null &&
                target.availableActions.includes("SKIP") ? (
                  <TargetAction
                    label={
                      structureChange &&
                      target.executionStatus === "PARTIALLY_COMPLETED"
                        ? "잔여 제외"
                        : "건너뛰기"
                    }
                    disabled={actionLoading}
                    onClick={() => onTargetAction(target.id!, "skip")}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyText>이 작업에 포함된 대상이 없습니다.</EmptyText>
      )}
    </div>
  );
}

function TargetAction({
  label,
  disabled,
  primary = false,
  onClick,
}: {
  label: string;
  disabled: boolean;
  primary?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className={`rounded-md border px-2 py-1 text-xs font-semibold disabled:opacity-45 ${
        primary
          ? "border-primary bg-primary text-white"
          : "border-input bg-white text-[#34503b]"
      }`}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      {label}
    </button>
  );
}

function targetKey(target: WorkOperation["targets"][number]) {
  return (
    target.id ??
    `${target.targetReferenceType}-${target.orchidGroupId ?? target.inboundRecordId}`
  );
}

function targetTitle(target: WorkOperation["targets"][number]) {
  if (target.targetReferenceType === "INBOUND_RECORD") {
    return `${target.varietyName} · 입고 #${target.inboundRecordId}`;
  }
  return `${target.varietyName} · 난 묶음 #${target.orchidGroupId}`;
}

function targetLocation(target: WorkOperation["targets"][number]) {
  if (target.targetReferenceType === "INBOUND_RECORD") {
    return target.locationSnapshot.tempLocation ?? "임시 위치 미지정";
  }
  return `${target.locationSnapshot.houseNumber}동 ${target.locationSnapshot.physicalBedNumber}다이 ${target.locationSnapshot.bedZoneName}`;
}
