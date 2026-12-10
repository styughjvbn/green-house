"use client";

import { useState, type ReactNode } from "react";
import { FilterResetButton } from "@/shared/ui/FilterControls";
import { hasFilterConditions } from "@/shared/ui/listFilterBadges";
import { useSearchParams } from "next/navigation";
import { TabError, TabSplit, TabStack } from "@/shared/ui/TabLayout";
import { readInboundRouteState } from "../lib/inventoryRouteState";
import { useInboundRecords } from "../model/useInboundRecords";
import type { InboundRecordUpdatePayload } from "../model/types";
import { InboundDetailCard } from "./inbound/InboundDetailCard";
import {
  CancelDialog,
  InboundCreateDialog,
  InboundPottingDialog,
} from "./inbound/InboundDialogs";
import { InboundFilters } from "./inbound/InboundFilters";
import { InboundList } from "./inbound/InboundList";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/shared/ui/primitives/dialog";

export function InventoryInboundPage() {
  const routeState = readInboundRouteState(useSearchParams());
  const inbound = useInboundRecords({ routeState });
  const [dialog, setDialog] = useState<
    "create" | "potting" | "pottingVoid" | "cancel" | null
  >(null);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState<InboundRecordUpdatePayload>({
    inboundDate: "",
  });
  const selected = inbound.selected;

  function openPlacementDialog(nextDialog: "create" | "potting") {
    setDialog(nextDialog);
    inbound.enableHouses();
  }

  const placementDialogOpen = dialog === "create" || dialog === "potting";
  const placementDialogWaiting =
    placementDialogOpen &&
    (!inbound.houses.length || inbound.housesLoading || !!inbound.housesError);

  const toolbar = (columnSettings: ReactNode) => (
    <InboundFilters
      filters={inbound.filters}
      appliedFilters={routeState.filters}
      columnSettings={columnSettings}
      loading={inbound.loading}
      onChange={inbound.updateFilter}
      onRemove={inbound.removeFilters}
      onReset={inbound.reset}
      onResetFilters={inbound.resetPopupFilters}
      onSearch={inbound.search}
    />
  );
  const emptyAction =
    inbound.query.isSuccess &&
    !inbound.loading &&
    !inbound.error &&
    inbound.pageData.totalElements === 0 ? (
      <FilterResetButton
        className="lg:mt-0"
        label="전체 초기화"
        onClick={inbound.reset}
      />
    ) : undefined;

  return (
    <main className="flex h-full min-h-0 min-w-0 flex-col">
      <TabStack>
        <TabError message={inbound.error} />

        <TabSplit
          columns="lg:grid-cols-[minmax(0,1.15fr)_minmax(24rem,0.95fr)]"
          gap="gap-3"
        >
          <InboundList
            hasAppliedFilters={hasFilterConditions(routeState.filters)}
            toolbar={toolbar}
            emptyAction={emptyAction}
            loading={inbound.loading}
            pageData={inbound.pageData}
            selectedId={selected?.id}
            onOpenCreate={() => openPlacementDialog("create")}
            onPageChange={inbound.changePage}
            onPageSizeChange={inbound.changePageSize}
            onSelect={(id) => {
              setEditing(false);
              inbound.select(id);
            }}
          />

          {selected ? (
            <InboundDetailCard
              editForm={editForm}
              editing={editing}
              record={selected}
              onEditFormChange={(updater) =>
                setEditForm((current) => updater(current))
              }
              onOpenCancel={() => setDialog("cancel")}
              onOpenPotting={() => openPlacementDialog("potting")}
              onOpenPottingVoid={() => setDialog("pottingVoid")}
              onSubmitUpdate={async () => {
                await inbound.update(selected.id, editForm);
                setEditing(false);
              }}
              onToggleEditing={(nextEditing, form) => {
                setEditing(nextEditing);
                if (nextEditing) {
                  setEditForm(form);
                }
              }}
            />
          ) : null}
        </TabSplit>

        <InboundCreateDialog
          houses={inbound.houses}
          open={dialog === "create" && !placementDialogWaiting}
          varieties={inbound.varietyOptions}
          onClose={() => setDialog(null)}
          onSubmit={async (payload) => {
            await inbound.create(payload);
            inbound.changePage(0);
            setDialog(null);
          }}
        />

        <InboundPottingDialog
          houses={inbound.houses}
          key={selected?.id ?? "no-inbound-selection"}
          open={dialog === "potting" && !!selected && !placementDialogWaiting}
          record={selected}
          onClose={() => setDialog(null)}
          onSubmit={async (payload) => {
            if (!selected) return;
            await inbound.pot(selected.id, payload);
            setDialog(null);
          }}
        />

        <PlacementDataDialog
          error={inbound.housesError}
          loading={placementDialogOpen && inbound.housesLoading}
          open={placementDialogWaiting}
          onClose={() => setDialog(null)}
          onRetry={() => void inbound.retryHouses()}
        />

        <CancelDialog
          open={dialog === "cancel" && !!selected}
          title="입고 기록 취소"
          description={
            selected?.inboundType === "FLASK_SEEDLING" &&
            selected.status === "PLACED"
              ? "포트 작업 결과를 되돌린 뒤 입고 기록까지 취소합니다. 같은 포트 작업의 다른 입고가 있으면 함께 포트 대기 상태로 돌아갑니다."
              : "입고로 생성된 난 묶음을 되돌리고 입고 기록을 취소합니다."
          }
          onClose={() => setDialog(null)}
          onSubmit={async (memo) => {
            if (!selected) return;
            await inbound.cancel(selected.id, memo);
            setDialog(null);
          }}
        />

        <CancelDialog
          open={dialog === "pottingVoid" && !!selected}
          title="포트 작업 취소"
          description="생성된 난 묶음을 되돌리고 입고 기록을 포트 작업 대기 상태로 복원합니다. 같은 포트 작업에 포함된 다른 입고도 함께 복원됩니다."
          onClose={() => setDialog(null)}
          onSubmit={async (reason) => {
            if (!selected) return;
            await inbound.voidPotting(selected.id, reason);
            setDialog(null);
          }}
        />
      </TabStack>
    </main>
  );
}

function PlacementDataDialog({
  error,
  loading,
  open,
  onClose,
  onRetry,
}: {
  error: string | null;
  loading: boolean;
  open: boolean;
  onClose: () => void;
  onRetry: () => void;
}) {
  if (!open) return null;

  return (
    <Dialog
      open={true}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="z-[1201] max-w-sm rounded-md bg-white p-5 shadow-xl"
        overlayClassName="z-[1200] bg-black/30"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">농장 배치 정보</DialogTitle>
        <h2 className="text-base font-bold text-foreground">농장 배치 정보</h2>
        <p className="mt-2 text-sm text-[#526057]">
          {error
            ? error
            : loading
              ? "농장 배치 정보를 불러오는 중입니다."
              : "농장 배치 정보를 준비하고 있습니다."}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            className="rounded-md border border-[#d4dbd5] px-4 py-2 text-sm font-semibold"
            type="button"
            onClick={onClose}
          >
            닫기
          </button>
          {error ? (
            <button
              className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-white"
              type="button"
              onClick={onRetry}
            >
              다시 시도
            </button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
