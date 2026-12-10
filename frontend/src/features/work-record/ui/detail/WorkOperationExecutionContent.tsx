import { type ResultCorrection } from "../../lib/workResultCorrections";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { OrchidGroup, WorkOperation } from "@/entities/farm/types";
import { WorkOperationCorrectionForm } from "@/features/orchid-management";
import { fetchApi } from "@/shared/api/client";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/shared/ui/primitives/dialog";
import type {
  WorkCorrectionDetail,
  WorkExecutionDetail,
  WorkExecutionResult,
  WorkExecutionSource,
} from "../../model/types";
import { farmQueryKeys } from "@/entities/farm/model/farmQueryKeys";

export function ExecutionContent({
  operation,
  actionLoading,
  execution,
  resultCorrections,
  quantityCorrections,
}: {
  operation: WorkOperation;
  actionLoading: boolean;
  execution: WorkExecutionDetail;
  resultCorrections: Map<number, ResultCorrection[]>;
  quantityCorrections: Array<{
    event: WorkCorrectionDetail;
    change: NonNullable<WorkCorrectionDetail["quantityBalances"]>[number];
  }>;
}) {
  return (
    <div className="mt-2 space-y-1 text-xs text-[#526057]">
      {execution.inboundRecordId != null ? (
        <p>입고 기록 #{execution.inboundRecordId}</p>
      ) : null}
      {execution.sources.map((source, index) => (
        <p key={`${source.orchidGroupId}-${index}`}>{sourceLine(source)}</p>
      ))}
      {execution.results.length > 0 ? (
        <div className="mt-3 space-y-2">
          {execution.results.map((result, index) => (
            <ExecutionResultCard
              operation={operation}
              actionLoading={actionLoading}
              index={index}
              key={`${result.orchidGroupId ?? "result"}-${index}`}
              result={result}
              corrections={
                result.orchidGroupId == null
                  ? []
                  : (resultCorrections.get(result.orchidGroupId) ?? [])
              }
            />
          ))}
        </div>
      ) : null}
      {execution.actualQuantity != null ? (
        <p>실제 수량 {execution.actualQuantity}분</p>
      ) : null}
      {execution.lossQuantity != null && execution.lossQuantity > 0 ? (
        <p>손실 수량 {execution.lossQuantity}분</p>
      ) : null}
      {execution.increaseQuantity != null && execution.increaseQuantity > 0 ? (
        <p>증식 수량 {execution.increaseQuantity}분</p>
      ) : null}
      {quantityCorrections.length ? (
        <div className="space-y-2 border-t border-[#ead7b4] pt-2 text-[#85550e]">
          <p>
            위 수량은 최초 실행 기록입니다. 아래에 작업 기록 정정을 표시합니다.
          </p>
          {quantityCorrections.map(({ event, change }) => (
            <div key={event.id}>
              <p>
                정정: 투입 {change.before?.inputQuantity} →{" "}
                {change.after?.inputQuantity} · 결과{" "}
                {change.before?.resultQuantity} → {change.after?.resultQuantity}
                분
              </p>
              <p>
                손실 {change.before?.lossQuantity} →{" "}
                {change.after?.lossQuantity} · 증식{" "}
                {change.before?.increaseQuantity} →{" "}
                {change.after?.increaseQuantity}분
              </p>
              <p>
                {event.reason} · {formatDateTime(event.createdAt ?? "")}{" "}
                {event.worker ? `· ${event.worker}` : ""}
              </p>
            </div>
          ))}
        </div>
      ) : null}
      {execution.reason ? <p>사유: {execution.reason}</p> : null}
      {execution.linkedWorkOperationId != null ? (
        <p>연결 작업 #{execution.linkedWorkOperationId}</p>
      ) : null}
    </div>
  );
}

function sourceLine(source: WorkExecutionSource) {
  const id = `원본 난 묶음 #${source.orchidGroupId}`;
  const values: string[] = [];
  if (
    source.beforeQuantity != null &&
    source.afterQuantity != null &&
    source.inputQuantity != null
  ) {
    values.push(
      `수량 ${source.beforeQuantity} → ${source.afterQuantity}분 · ${source.inputQuantity}분 처리`,
    );
  } else if (source.inputQuantity != null) {
    values.push(`투입 ${source.inputQuantity}분`);
  }
  if (source.remainingQuantity != null && source.afterQuantity == null) {
    values.push(`잔여 ${source.remainingQuantity}분`);
  }
  if (source.beforeStatus && source.afterStatus) {
    values.push(`상태 ${source.beforeStatus} → ${source.afterStatus}`);
  }
  if (source.fromBedZoneId != null) {
    values.push(`이동 전 구역 #${source.fromBedZoneId}`);
  }
  return values.length > 0 ? `${id} · ${values.join(" · ")}` : id;
}

function ExecutionResultCard({
  operation,
  actionLoading,
  result,
  index,
  corrections,
}: {
  operation: WorkOperation;
  actionLoading: boolean;
  result: WorkExecutionResult;
  index: number;
  corrections: ResultCorrection[];
}) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [returnFocus, setReturnFocus] = useState<HTMLButtonElement | null>(
    null,
  );
  const groupId = result.orchidGroupId;
  const group = useQuery({
    queryKey: farmQueryKeys.orchidGroups.detail(groupId),
    queryFn: ({ signal }) =>
      fetchApi<OrchidGroup>(`/orchid-groups/${groupId}`, { signal }),
    enabled: editing && groupId != null,
  });
  function closeEditor() {
    setEditing(false);
  }
  const attributes: string[] = [];
  if (result.quantity != null)
    attributes.push(
      corrections.length
        ? `실행 당시 ${result.quantity}분`
        : `${result.quantity}분`,
    );
  if (result.purpose) attributes.push(purposeLabel(result.purpose));
  if (result.potSize) attributes.push(result.potSize);
  if (result.ageYear != null) attributes.push(`${result.ageYear}년생`);
  if (result.placementType) attributes.push(result.placementType);
  if (result.trayCount != null) attributes.push(`${result.trayCount}판`);

  const location = result.location
    ? `${result.location.houseNumber}동 ${result.location.physicalBedNumber}다이 ${result.location.bedZoneName}`
    : result.bedZoneId != null
      ? `구역 #${result.bedZoneId}`
      : null;
  const placement: string[] = [];
  if (location) placement.push(location);
  if (result.startPosition != null && result.endPosition != null) {
    placement.push(`위치 ${result.startPosition}~${result.endPosition}`);
  }

  return (
    <div className="rounded-md border border-border bg-muted p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-bold text-[#26352b]">
          결과 {index + 1}
          {result.varietyName ? ` · ${result.varietyName}` : ""}
        </p>
        {result.orchidGroupId != null ? (
          <div className="flex items-center gap-2">
            <p className="text-[11px] text-[#7a857d]">
              난 묶음 #{result.orchidGroupId}
            </p>
            {operation.availableActions.includes("CORRECT") ? (
              <button
                aria-label={`난 묶음 #${result.orchidGroupId} 보정`}
                aria-haspopup="dialog"
                className="rounded border border-[#ead7b4] bg-warning-soft px-2 py-1 text-xs font-semibold text-[#85550e] hover:bg-[#ffe4b4] disabled:opacity-50"
                disabled={actionLoading || saving}
                type="button"
                onClick={(event) => {
                  setReturnFocus(event.currentTarget);
                  setEditing(!editing);
                }}
              >
                보정
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      {attributes.length > 0 ? (
        <p className="mt-1.5 font-semibold text-foreground-subtle">
          {attributes.join(" · ")}
        </p>
      ) : null}
      {placement.length > 0 ? (
        <p className="mt-1 text-[#526057]">{placement.join(" · ")}</p>
      ) : null}
      {result.memo ? (
        <p className="mt-1 text-[#526057]">메모: {result.memo}</p>
      ) : null}
      {editing ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !saving) closeEditor();
          }}
        >
          <DialogContent
            className="max-h-[calc(100dvh-2rem)] max-w-xl overflow-y-auto rounded-md"
            showCloseButton={false}
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              if (returnFocus?.isConnected) {
                event.preventDefault();
                returnFocus.focus();
              }
            }}
            onEscapeKeyDown={(event) => {
              if (saving) event.preventDefault();
            }}
            onPointerDownOutside={(event) => {
              if (saving) event.preventDefault();
            }}
          >
            <DialogTitle className="sr-only">
              난 묶음 #{result.orchidGroupId} 보정
            </DialogTitle>
            {group.isError ? (
              <div role="alert">
                <p>{group.error.message}</p>
                <button type="button" onClick={() => void group.refetch()}>
                  다시 시도
                </button>
              </div>
            ) : group.isPending ? (
              <p role="status">현재 난 묶음 확인 중</p>
            ) : (
              <WorkOperationCorrectionForm
                key={group.data.id}
                originalWorkOperationId={operation.id}
                orchidGroup={group.data}
                showHistory={false}
                onClose={closeEditor}
                onSaved={closeEditor}
                onPendingChange={setSaving}
              />
            )}
          </DialogContent>
        </Dialog>
      ) : null}
      {corrections.length > 0 ? (
        <ol className="mt-3 space-y-2 border-t border-[#ead7b4] pt-3">
          {corrections.map(({ event, adjustment }) => (
            <li key={event.id} className="text-[#85550e]">
              {adjustment.beforeQuantity !== adjustment.afterQuantity ? (
                <p className="font-semibold">
                  수량 {adjustment.beforeQuantity} → {adjustment.afterQuantity}
                  분
                </p>
              ) : null}
              {adjustment.beforeStatus !== adjustment.afterStatus ? (
                <p className="font-semibold">
                  상태 {adjustment.beforeStatus} → {adjustment.afterStatus}
                </p>
              ) : null}
              <p className="mt-1">사유: {event.reason}</p>
              <p className="mt-1 text-muted-foreground">
                {formatDateTime(event.createdAt ?? "")}
                {event.worker ? ` · ${event.worker}` : ""}
              </p>
              {event.memo ? <p className="mt-1">메모: {event.memo}</p> : null}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

export function hasDisplayResult(execution: WorkExecutionDetail) {
  return (
    execution.resultType !== "RECORD_ONLY" &&
    (execution.sources.length > 0 ||
      execution.results.length > 0 ||
      execution.actualQuantity != null ||
      execution.lossQuantity != null ||
      execution.increaseQuantity != null ||
      execution.reason != null ||
      execution.linkedWorkOperationId != null)
  );
}

export function resultTypeLabel(resultType: string) {
  return (
    {
      DISCARD: "폐기 결과",
      MOVE: "자리 이동 결과",
      MOVEMENT: "자리 이동 결과",
      POTTING: "포트 작업 결과",
      REPOT: "분갈이 결과",
      DIVIDE: "분주 결과",
      MERGE: "합식 결과",
    }[resultType] ?? "작업 결과"
  );
}

function purposeLabel(purpose: string) {
  return (
    {
      NORMAL: "일반",
      DIVIDE_CANDIDATE: "분주 예정",
      HELD: "별도 보관",
    }[purpose] ?? purpose
  );
}

export function formatDateTime(value: string) {
  return value.length >= 16 ? value.slice(0, 16).replace("T", " ") : value;
}
