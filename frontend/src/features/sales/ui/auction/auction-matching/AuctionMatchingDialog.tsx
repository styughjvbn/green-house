import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/ui/primitives/dialog";
import type { AuctionResultFormPayload } from "../../../api/types";
import { getAuctionLot } from "../../../api/salesApi";
import { salesQueryKeys } from "../../../model/salesQueryKeys";
import { AuctionResultDialog } from "../AuctionResultDialog";
import { AuctionResultPane } from "./AuctionResultPane";
import { MatchingActionBar } from "./MatchingActionBar";
import { MatchingConnectionLayer } from "./MatchingConnectionLayer";
import { ShipmentLotPane } from "./ShipmentLotPane";
import {
  confirmMatchingContext,
  matchingContextOptions,
  type MatchingConnection,
  type MatchingContext,
  type MatchingLot,
  type MatchingResult,
} from "./auctionMatchingQueries";
import { toggleKey, toolButton } from "./matchingPaneStyles";
import { useConnectionPositions } from "./useConnectionPositions";

const emptyConnections: MatchingConnection[] = [];

export function AuctionMatchingDialog({
  referenceId,
  focusedResultId,
  onClose,
  onRestoreFocus,
  onManualResult,
  loading,
}: {
  referenceId: number;
  focusedResultId?: number;
  onClose: () => void;
  onRestoreFocus: () => void;
  onManualResult: (
    lotId: number,
    data: AuctionResultFormPayload,
  ) => Promise<void>;
  loading: boolean;
}) {
  const { data: context, error } = useQuery(
    matchingContextOptions(referenceId),
  );
  const [saving, setSaving] = useState(false);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="grid h-[min(870px,calc(100dvh-1.25rem))] max-w-[1140px] grid-rows-[auto_minmax(0,1fr)_auto] gap-2.5 rounded-xl border border-[#dfe5dc] bg-white p-3.5 text-[#17251b]"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onRestoreFocus();
        }}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-[#e7ebe5] px-1 pb-2">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1">
            <DialogTitle className="shrink-0 text-lg font-bold">
              경매 결과 대사
            </DialogTitle>
            <DialogDescription className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-[#5c6960] tabular-nums">
              <span className="font-semibold text-[#39483e]">
                {context?.referenceSlipId == null
                  ? `기준 LOT #${referenceId}`
                  : `기준 전표 #${context.referenceSlipId}`}
                {context && ` · ${context.referenceDate} · ${context.market}`}
              </span>
              {context && (
                <>
                  <span className="whitespace-nowrap">
                    출하 {context.shipmentFrom} ~ {context.auctionTo}
                  </span>
                  <span className="whitespace-nowrap">
                    경매 {context.referenceDate} ~ {context.auctionTo}
                  </span>
                </>
              )}
            </DialogDescription>
          </div>
          {context ? (
            <div className="flex shrink-0 gap-3 text-xs text-[#5c6960] max-[720px]:hidden">
              <span className="flex items-center gap-1.5">
                <span className="w-5 border-t-2 border-[#159447]" />
                기존 연결
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-5 border-t-2 border-dashed border-[#3d6f91]" />
                선택 중
              </span>
            </div>
          ) : (
            <button type="button" className={toolButton} onClick={onClose}>
              닫기
            </button>
          )}
        </header>
        {context ? (
          <MatchingWorkspace
            context={context}
            focusedResultId={focusedResultId}
            onClose={onClose}
            loading={loading}
            onManualResult={onManualResult}
            onSavingChange={setSaving}
          />
        ) : (
          <div className="rounded-md border border-[#dfe5dc] p-4 text-sm">
            {error ? (
              <p role="alert">{error.message}</p>
            ) : (
              <p role="status">대사 자료를 불러오는 중입니다.</p>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function MatchingWorkspace({
  context,
  focusedResultId,
  onClose,
  onSavingChange,
  onManualResult,
  loading,
}: {
  context: MatchingContext;
  focusedResultId?: number;
  onClose: () => void;
  onSavingChange: (saving: boolean) => void;
  onManualResult: (
    lotId: number,
    data: AuctionResultFormPayload,
  ) => Promise<void>;
  loading: boolean;
}) {
  const client = useQueryClient();
  const referenceId = context.referenceLotId ?? 0;
  const [lotId, setLotId] = useState(referenceId);
  const [picked, setPicked] = useState(() => new Set<number>());
  const [notice, setNotice] = useState("");
  const [directId, setDirectId] = useState<number | null>(null);
  const directTrigger = useRef<HTMLButtonElement>(null);
  const shipmentGroups = context.shipmentGroups ?? [];
  const auctionGroups = context.auctionGroups ?? [];
  const connections = context.connections ?? emptyConnections;
  const currentLot = shipmentGroups
    .flatMap((group) => group.lots ?? [])
    .find((lot) => lot.lotId === lotId);
  const results = auctionGroups.flatMap((group) =>
    (group.results ?? []).flatMap((row) =>
      row.resultId != null && picked.has(row.resultId)
        ? [{ row, date: group.auctionDate ?? "" }]
        : [],
    ),
  );
  const quantity = results.reduce(
    (total, { row }) => total + (row.quantity ?? 0),
    0,
  );
  const amount = results.reduce(
    (total, { row }) => total + (row.saleAmount ?? 0),
    0,
  );
  const links = useMemo(() => {
    const byResult = new Map<number, MatchingConnection[]>();
    for (const connection of connections) {
      if (connection.collectedResultId == null) continue;
      const group = byResult.get(connection.collectedResultId) ?? [];
      group.push(connection);
      byResult.set(connection.collectedResultId, group);
    }
    return byResult;
  }, [connections]);
  const lines = useConnectionPositions(connections, lotId, picked);
  const direct = useQuery({
    queryKey: salesQueryKeys.auction.lot(directId ?? 0),
    queryFn: ({ signal }) => getAuctionLot(directId!, signal),
    enabled: directId != null,
  });
  const mutation = useMutation({
    mutationFn: () =>
      confirmMatchingContext(referenceId, {
        lotId,
        results: results.map(({ row }) => ({
          resultId: row.resultId,
          observationId: row.observationId,
          correctionId: row.correctionId,
        })),
      }),
    onMutate: () => {
      setNotice("");
      onSavingChange(true);
    },
    onSuccess: async (receipt) => {
      setPicked(new Set());
      setNotice(
        `LOT #${lotId}에 ${receipt.confirmedCount ?? 0}건을 연결했습니다.`,
      );
      await Promise.all([
        client.invalidateQueries({ queryKey: salesQueryKeys.auction.all }),
        client.invalidateQueries({ queryKey: salesQueryKeys.slips.all }),
        ...[
          "fax-auction-result-groups",
          "fax-auction-result-rows",
          "collected-auction-review",
          "collected-auction-match-preview",
        ].map((key) => client.invalidateQueries({ queryKey: ["sales", key] })),
      ]);
    },
    onError: () => {
      void client.invalidateQueries({
        queryKey: matchingContextOptions(referenceId).queryKey,
      });
    },
    onSettled: () => onSavingChange(false),
  });

  const valid =
    picked.size > 0 &&
    picked.size === results.length &&
    results.every(({ row, date }) => eligible(currentLot, row, date)) &&
    quantity <= (currentLot?.waiting ?? 0);

  function selectLot(next: number) {
    if (next === lotId) return;
    mutation.reset();
    setNotice("");
    setDirectId(null);
    setPicked(new Set());
    setLotId(next);
  }

  return (
    <>
      <div className="grid min-h-0 grid-cols-[minmax(0,1fr)_clamp(28px,8vw,100px)_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] max-[720px]:grid-cols-1 max-[720px]:grid-rows-2 max-[720px]:gap-2">
        <ShipmentLotPane
          groups={shipmentGroups}
          market={context.market ?? ""}
          selectedId={lotId}
          referenceId={referenceId}
          viewport={lines.lotViewport}
          onScroll={lines.onScroll}
          register={lines.register}
          pending={mutation.isPending || (directId !== null && !direct.isError)}
          onSelect={selectLot}
        />
        <MatchingConnectionLayer
          layerRef={lines.svg}
          positions={lines.positions}
        />
        <AuctionResultPane
          groups={auctionGroups}
          market={context.market ?? ""}
          selected={picked}
          focusedResultId={focusedResultId}
          links={links}
          viewport={lines.resultViewport}
          onScroll={lines.onScroll}
          register={lines.register}
          canSelect={(row, date) =>
            !mutation.isPending &&
            (directId === null || direct.isError) &&
            row.resultId != null &&
            (picked.has(row.resultId) ||
              (picked.size < (context.maxSelections ?? 50) &&
                eligible(currentLot, row, date)))
          }
          onToggle={(id) => {
            mutation.reset();
            setNotice("");
            setPicked((current) => toggleKey(current, id));
          }}
        />
      </div>
      <MatchingActionBar
        lot={currentLot}
        count={picked.size}
        quantity={quantity}
        amount={amount}
        pending={mutation.isPending}
        valid={valid}
        directPending={directId !== null && direct.isPending}
        error={
          mutation.error?.message ??
          (directId !== null ? direct.error?.message : undefined)
        }
        notice={
          notice ||
          (picked.size === context.maxSelections
            ? `한 번에 ${picked.size}건까지 선택할 수 있습니다.`
            : undefined)
        }
        directTrigger={directTrigger}
        onConfirm={() => {
          if (valid) {
            setDirectId(null);
            mutation.mutate();
          }
        }}
        onClose={onClose}
        onDirect={() => {
          mutation.reset();
          setDirectId(lotId);
          if (direct.isError) void direct.refetch();
        }}
      />
      {directId !== null && direct.data && (
        <AuctionResultDialog
          lot={direct.data}
          loading={loading}
          onClose={() => setDirectId(null)}
          onRestoreFocus={() => directTrigger.current?.focus()}
          onSubmit={async (payload) => {
            await onManualResult(directId, payload);
            setPicked(new Set());
            setNotice(`LOT #${directId}에 직접 입력한 결과를 저장했습니다.`);
          }}
        />
      )}
    </>
  );
}

function eligible(
  lot: MatchingLot | undefined,
  row: MatchingResult,
  date: string,
) {
  return (
    !!lot?.selectable &&
    row.state === "UNLINKED" &&
    !!row.observationId &&
    date >= (lot.firstAuctionDate ?? "") &&
    date <= (lot.lastAuctionDate ?? "") &&
    (!row.printedShipmentDate ||
      row.printedShipmentDate >= (lot.firstAuctionDate ?? ""))
  );
}
