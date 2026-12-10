"use client";

import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import type { House, WorkTargetPreview, WorkType } from "@/entities/farm/types";
import { previewWorkOperationTargets } from "../../api/workRecordApi";
import {
  workHousesQueryOptions,
  workTypesQueryOptions,
} from "../../model/workRecordQueryOptions";
import { useWorkOperationRegistration } from "../../model/registration/useWorkOperationRegistration";
import { manualWorkTargetSource } from "../../model/workTargetSource";
import { WorkRecordResultDialog } from "./WorkRecordResultDialog";
import { InboundPottingTargetDialog } from "./InboundPottingTargetDialog";
import { WorkOperationPlanForm } from "./WorkOperationPlanForm";
import { WorkTargetSelectionDialog } from "./WorkTargetSelectionDialog";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/shared/ui/primitives/dialog";
import { Button } from "@/shared/ui/primitives/button";
import { DISCARD_DRAFT_CONFIRM, useConfirm } from "@/shared/ui/ConfirmDialog";

import { workRecordQueryKeys } from "@/features/work-record/model/workRecordQueryKeys";
export function WorkOperationRegistrationDialog({
  presetOrchidGroupIds = [],
  presetWorkTypeCode,
  onClose,
  onSaved,
}: {
  presetOrchidGroupIds?: number[];
  presetWorkTypeCode?: string;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const housesQuery = useQuery(workHousesQueryOptions());
  const workTypesQuery = useQuery(workTypesQueryOptions());
  const presetPreviewQuery = useQuery({
    queryKey:
      workRecordQueryKeys.registration.presetTargets(presetOrchidGroupIds),
    queryFn: () =>
      previewWorkOperationTargets(manualWorkTargetSource(presetOrchidGroupIds)),
    enabled: presetOrchidGroupIds.length > 0,
  });
  const error =
    housesQuery.error ?? workTypesQuery.error ?? presetPreviewQuery.error;
  const presetPreviewLoading =
    presetOrchidGroupIds.length > 0 && presetPreviewQuery.data == null;

  if (
    housesQuery.data == null ||
    workTypesQuery.data == null ||
    presetPreviewLoading
  ) {
    return (
      <WorkOperationRegistrationStatusDialog
        error={error}
        onClose={onClose}
        onRetry={() =>
          void Promise.all([
            housesQuery.refetch(),
            workTypesQuery.refetch(),
            ...(presetOrchidGroupIds.length > 0
              ? [presetPreviewQuery.refetch()]
              : []),
          ])
        }
      />
    );
  }

  return (
    <WorkOperationRegistrationContent
      houses={housesQuery.data}
      presetOrchidGroupIds={presetOrchidGroupIds}
      presetPreview={presetPreviewQuery.data ?? null}
      presetWorkTypeCode={presetWorkTypeCode}
      workTypes={workTypesQuery.data}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

function WorkOperationRegistrationContent({
  houses,
  presetOrchidGroupIds,
  presetPreview,
  presetWorkTypeCode,
  workTypes,
  onClose,
  onSaved,
}: {
  houses: House[];
  presetOrchidGroupIds: number[];
  presetPreview: WorkTargetPreview | null;
  presetWorkTypeCode?: string;
  workTypes: WorkType[];
  onClose: () => void;
  onSaved?: () => void;
}) {
  const confirm = useConfirm();
  const registration = useWorkOperationRegistration({
    houses,
    onClose,
    onSaved,
    presetOrchidGroupIds,
    presetPreview,
    presetWorkTypeCode,
    workTypes,
  });
  const requestClose = async () => {
    if (!registration.isDirty || (await confirm(DISCARD_DRAFT_CONFIRM))) {
      onClose();
    }
  };

  return (
    <Dialog
      open={true}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) requestClose();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="z-[1001] flex max-h-[calc(100dvh-2rem)] max-w-6xl flex-col overflow-hidden rounded-md bg-[#f5fbf5] shadow-xl"
        overlayClassName="z-[1000] bg-black/35"
        showCloseButton={false}
        onInteractOutside={(event) => {
          if (registration.isDirty) event.preventDefault();
        }}
      >
        <DialogTitle className="sr-only">작업 등록</DialogTitle>
        <header className="flex shrink-0 items-start justify-between border-b border-[#dbe8dc] bg-white px-5 py-3">
          <div className="flex items-end gap-3">
            <h2 className="text-xl font-semibold text-foreground">작업 등록</h2>
            <p className="text-sm text-[#5c6a60]">
              완료된 작업을 기록하거나 기간을 정해 작업을 계획합니다.
            </p>
          </div>
          <button
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#d9dfda] text-[#435047] hover:bg-muted"
            type="button"
            onClick={requestClose}
            aria-label="닫기"
          >
            <X className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 overflow-y-auto p-5">
          {registration.errorMessage ? (
            <p className="rounded-md border border-[#c25a3c] bg-destructive-soft p-3 text-sm text-[#8f2f19]">
              {registration.errorMessage}
            </p>
          ) : null}
          <WorkOperationPlanForm
            autoSplitWorkCount={registration.autoSplitWorkCount}
            canPreview={registration.canPreview}
            excludedIds={registration.excludedIds}
            form={registration.form}
            includedQuantity={registration.includedQuantity}
            includedTargetCount={registration.includedTargets.length}
            isDedicatedWorkflow={registration.isDedicatedWorkflow}
            isInboundPotting={registration.isInboundPotting}
            loading={registration.loading}
            optionsLoading={registration.optionsLoading}
            preview={registration.preview}
            registrationMode={registration.registrationMode}
            saveUnavailableReason={registration.saveUnavailableReason}
            selectedWorkType={registration.selectedWorkType}
            targetCount={
              registration.isInboundPotting
                ? registration.inboundRecordIds.size
                : registration.manualIds.size
            }
            targetLocked={registration.targetLocked}
            targetSummary={registration.targetSummary}
            workTypes={registration.schedulableWorkTypes}
            onCancel={requestClose}
            onChangeRegistrationMode={registration.setRegistrationMode}
            onLoadPreview={registration.loadPreview}
            onOpenTargetSelector={registration.openTargetSelector}
            onSave={registration.saveOperation}
            onSelectFarmTarget={registration.selectFarmTarget}
            onToggleExcluded={registration.toggleExcluded}
            onUpdateForm={registration.updateForm}
          />
        </div>
      </DialogContent>

      {registration.targetSelectorOpen ? (
        registration.isInboundPotting ? (
          <InboundPottingTargetDialog
            candidates={registration.inboundCandidates}
            initialSelectedIds={registration.inboundRecordIds}
            onClose={registration.closeTargetSelector}
            onConfirm={registration.confirmInboundTargets}
          />
        ) : (
          <WorkTargetSelectionDialog
            groups={registration.orchidGroups}
            houses={houses}
            initialSelectedIds={registration.manualIds}
            onClose={registration.closeTargetSelector}
            onConfirm={registration.confirmManualTargets}
          />
        )
      ) : null}

      {registration.recordResultOpen &&
      registration.selectedWorkType &&
      registration.recordResultKind ? (
        <WorkRecordResultDialog
          candidates={registration.inboundCandidates}
          form={registration.form}
          houses={houses}
          inboundRecordIds={registration.inboundRecordIds}
          kind={registration.recordResultKind}
          orchidGroupIds={registration.recordTargetIds}
          orchidGroups={registration.orchidGroups}
          targets={registration.includedTargets}
          workType={registration.selectedWorkType}
          onClose={registration.closeRecordResult}
          onSaved={registration.recordSaved}
        />
      ) : null}
    </Dialog>
  );
}

function WorkOperationRegistrationStatusDialog({
  error,
  onClose,
  onRetry,
}: {
  error: Error | null;
  onClose: () => void;
  onRetry: () => void;
}) {
  return (
    <Dialog
      open={true}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="z-[1001] max-w-sm rounded-md bg-white p-5 shadow-xl"
        overlayClassName="z-[1000] bg-black/35"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">작업 등록 정보</DialogTitle>
        <p className="text-sm font-semibold text-[#26352b]">
          {error
            ? "작업 등록 정보를 불러오지 못했습니다."
            : "작업 등록 정보를 불러오는 중입니다."}
        </p>
        {error ? (
          <p className="mt-2 text-sm text-[#8f2f19]">{error.message}</p>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button
            variant="outline"
            className="px-3"
            type="button"
            onClick={onClose}
          >
            닫기
          </Button>
          {error ? (
            <Button className="px-3" type="button" onClick={onRetry}>
              다시 시도
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
