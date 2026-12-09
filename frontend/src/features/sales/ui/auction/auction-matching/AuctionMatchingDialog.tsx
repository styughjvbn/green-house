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
import {
  collectedAuctionReviewOptions,
  confirmCollectedAuctionResult,
  type CollectedAuctionConfirmation,
} from "../collectedAuctionReviewQueries";
import { AuctionResultPane } from "./AuctionResultPane";
import { CollectedResultMatchingActions } from "./CollectedResultMatchingActions";
import { MatchingActionBar } from "./MatchingActionBar";
import { MatchingConnectionLayer } from "./MatchingConnectionLayer";
import { ShipmentLotPane } from "./ShipmentLotPane";
import {
  confirmMatchingContext,
  matchingEntryOptions,
  matchingBatchOptions,
  shipmentKey,
  resultKey,
  type FocusedItem,
  type MatchingConnection,
  type MatchingLot,
  type MatchingResult,
} from "./auctionMatchingQueries";
import { toolButton } from "./matchingPaneStyles";
import { useConnectionPositions } from "./useConnectionPositions";
import { useMatchingBatches } from "./useMatchingBatches";
import type { ConnectionBoundary } from "./connectionGeometry";

const emptyConnections: MatchingConnection[] = [];

export function AuctionMatchingDialog({
  entry,
  preferredLotId,
  onClose,
  onRestoreFocus,
  onManualResult,
  loading,
}: {
  entry: FocusedItem;
  preferredLotId?: number;
  onClose: () => void;
  onRestoreFocus: () => void;
  onManualResult: (
    lotId: number,
    data: AuctionResultFormPayload,
  ) => Promise<void>;
  loading: boolean;
}) {
  const { data: context, error } = useQuery(matchingEntryOptions(entry));
  const hasPreferredLot = entry.type === "result" && preferredLotId != null;
  const preferredEntry = useQuery({
    ...matchingEntryOptions({ type: "lot", id: preferredLotId ?? 0 }),
    enabled: hasPreferredLot,
  });
  const waitingForLot = hasPreferredLot && preferredEntry.isPending;
  const lot = preferredEntry.data;
  const preferredShipment =
    hasPreferredLot &&
    lot?.lotId === preferredLotId &&
    lot?.marketId === context?.marketId &&
    lot?.date &&
    lot.groupKey
      ? { id: preferredLotId, key: shipmentKey(lot.date, lot.groupKey) }
      : undefined;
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
              {context?.market ?? "출하 및 경매 결과를 조회합니다."}
            </DialogDescription>
          </div>
          {context && !waitingForLot ? (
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
        {context?.date && context.marketId != null && !waitingForLot ? (
          <MatchingWorkspace
            marketId={context.marketId}
            market={context.market ?? ""}
            initialDate={context.date}
            initialGroup={context.groupKey ?? ""}
            initialFocus={entry}
            preferredShipment={preferredShipment}
            maxSelections={context.maxSelections ?? 50}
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

type DatedFocus = FocusedItem & { key: string };
type PickedResult = { row: MatchingResult; date: string };

function MatchingWorkspace({
  marketId,
  market,
  initialDate,
  initialGroup,
  initialFocus,
  preferredShipment,
  maxSelections,
  onClose,
  onSavingChange,
  onManualResult,
  loading,
}: {
  marketId: number;
  market: string;
  initialDate: string;
  initialGroup: string;
  initialFocus: FocusedItem;
  preferredShipment?: { id: number; key: string };
  maxSelections: number;
  onClose: () => void;
  onSavingChange: (saving: boolean) => void;
  onManualResult: (
    lotId: number,
    data: AuctionResultFormPayload,
  ) => Promise<void>;
  loading: boolean;
}) {
  const client = useQueryClient();
  const initialKey = `${initialDate}/${initialGroup}`;
  const [focus, setFocus] = useState<DatedFocus>({
    ...initialFocus,
    key: initialKey,
  });
  const [target, setTarget] = useState<{ id: number; key: string } | null>(
    initialFocus.type === "lot"
      ? { id: initialFocus.id, key: initialKey }
      : null,
  );
  const lotId = target?.id ?? null;
  const referenceId = initialFocus.type === "lot" ? initialFocus.id : 0;
  const resultId = initialFocus.type === "result" ? initialFocus.id : undefined;
  const reviewOptions = collectedAuctionReviewOptions(resultId);
  const resultReview = useQuery(reviewOptions);
  const candidates = resultId == null ? undefined : new Map<number, string>();
  if (candidates) {
    for (const { lotId } of resultReview.data?.candidates ?? []) {
      if (lotId != null) candidates.set(lotId, "후보");
    }
    for (const { lotId } of resultReview.data?.suggested ?? []) {
      if (lotId != null && candidates.has(lotId)) candidates.set(lotId, "추천");
    }
  }
  const [picked, setPicked] = useState(() => new Map<number, PickedResult>());
  const [notice, setNotice] = useState("");
  const [directId, setDirectId] = useState<number | null>(null);
  const directTrigger = useRef<HTMLButtonElement>(null);
  const lotViewport = useRef<HTMLDivElement>(null);
  const resultViewport = useRef<HTMLDivElement>(null);
  const shipmentWindow = useMatchingBatches(
    "lot",
    marketId,
    initialFocus.type === "lot"
      ? initialKey
      : (preferredShipment?.key ?? `${initialDate}/`),
    lotViewport,
    initialFocus.type === "lot"
      ? { id: initialFocus.id }
      : preferredShipment
        ? { id: preferredShipment.id }
        : { groupAnchor: `${initialDate}/` },
  );
  const resultWindow = useMatchingBatches(
    "result",
    marketId,
    initialFocus.type === "result" ? initialKey : `${initialDate}/`,
    resultViewport,
    initialFocus.type === "result"
      ? { id: initialFocus.id }
      : { groupAnchor: `${initialDate}/` },
  );
  const focusInWindow = (
    focus.type === "lot" ? shipmentWindow : resultWindow
  ).cachedGroupKeys.includes(focus.key);
  const focusBatch = useQuery({
    ...matchingBatchOptions(focus.type, marketId, focus.key),
    enabled: !focusInWindow,
  });
  const cachedShipmentGroups =
    shipmentWindow.pages?.flatMap(
      ({ shipmentGroups }) => shipmentGroups ?? [],
    ) ?? [];
  const shipmentKeys = new Set(shipmentWindow.groupKeys);
  const auctionKeys = new Set(resultWindow.groupKeys);
  const shipmentGroups = cachedShipmentGroups.filter(
    ({ shipmentDate, shipmentId }) =>
      shipmentKeys.has(shipmentKey(shipmentDate ?? "", shipmentId ?? 0)),
  );
  const auctionGroups =
    resultWindow.pages?.flatMap(({ auctionGroups }) =>
      (auctionGroups ?? []).filter(({ auctionDate, round }) =>
        auctionKeys.has(resultKey(auctionDate ?? "", round)),
      ),
    ) ?? [];
  const targetInWindow = cachedShipmentGroups.some(({ lots }) =>
    lots?.some((lot) => lot.lotId === lotId),
  );
  const targetBatch = useQuery({
    ...matchingBatchOptions("lot", marketId, target?.key ?? initialKey),
    enabled: resultId == null && target !== null && !targetInWindow,
  });
  const currentLot = (
    targetInWindow ? cachedShipmentGroups : targetBatch.data?.shipmentGroups
  )
    ?.flatMap((group) => group.lots ?? [])
    .find((lot) => lot.lotId === lotId);
  const results = [...picked.values()];
  const quantity = results.reduce(
    (total, { row }) => total + (row.quantity ?? 0),
    0,
  );
  const amount = results.reduce(
    (total, { row }) => total + (row.saleAmount ?? 0),
    0,
  );
  const { connections, links, byLot } = useMemo(() => {
    const edges = new Map<string, MatchingConnection>();
    for (const week of [
      ...(shipmentWindow.pages ?? []),
      ...(resultWindow.pages ?? []),
      focusBatch.data,
    ]) {
      for (const edge of week?.connections ?? emptyConnections)
        edges.set(`${edge.lotId}/${edge.resultId}`, edge);
    }
    const byResult = new Map<number, MatchingConnection[]>();
    const byLot = new Map<number, MatchingConnection[]>();
    for (const edge of edges.values()) {
      if (edge.lotId == null || edge.resultId == null) continue;
      byResult.set(edge.resultId, [
        ...(byResult.get(edge.resultId) ?? []),
        edge,
      ]);
      byLot.set(edge.lotId, [...(byLot.get(edge.lotId) ?? []), edge]);
    }
    return { connections: [...edges.values()], links: byResult, byLot };
  }, [shipmentWindow.pages, resultWindow.pages, focusBatch.data]);
  const pickedIds = useMemo(() => new Set(picked.keys()), [picked]);
  const focusedEdges =
    focus.type === "lot" ? byLot.get(focus.id) : links.get(focus.id);
  const highlightedLots = new Set(
    focus.type === "lot"
      ? [focus.id]
      : focusedEdges?.flatMap(({ lotId }) => (lotId == null ? [] : [lotId])),
  );
  if (
    focus.type === "result" &&
    focus.id === initialFocus.id &&
    preferredShipment
  )
    highlightedLots.add(preferredShipment.id);
  const highlightedResults = new Set(
    focus.type === "result"
      ? [focus.id]
      : focusedEdges?.flatMap(({ resultId }) =>
          resultId == null ? [] : [resultId],
        ),
  );
  if (resultId != null) highlightedResults.add(resultId);
  const lines = useConnectionPositions(connections, lotId, pickedIds, focus, {
    lot: {
      viewport: lotViewport,
      from: shipmentWindow.groupKeys[0],
      to: shipmentWindow.groupKeys.at(-1),
    },
    result: {
      viewport: resultViewport,
      from: resultWindow.groupKeys[0],
      to: resultWindow.groupKeys.at(-1),
    },
  });

  function jump(boundary: ConnectionBoundary) {
    const edge = (boundary.side === "lot" ? byLot : links).get(
      boundary.targetId,
    )?.[0];
    if (!edge) return;
    if (boundary.side === "lot" && edge.shipmentDate && edge.shipmentId != null)
      shipmentWindow.jump(
        shipmentKey(edge.shipmentDate, edge.shipmentId),
        boundary.targetId,
        String(edge.shipmentId),
      );
    if (boundary.side === "result" && edge.auctionDate)
      resultWindow.jump(
        resultKey(edge.auctionDate, edge.auctionRound),
        boundary.targetId,
        `${edge.auctionDate}/${edge.auctionRound ?? ""}`,
      );
  }

  const direct = useQuery({
    queryKey: salesQueryKeys.auction.lot(directId ?? 0),
    queryFn: ({ signal }) => getAuctionLot(directId!, signal),
    enabled: directId != null,
  });

  async function refreshMatching() {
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
  }

  const resultConfirmation = useMutation({
    mutationFn: ({
      id,
      confirmation,
    }: {
      id: number;
      confirmation: CollectedAuctionConfirmation;
    }) => confirmCollectedAuctionResult(id, confirmation),
    onMutate: () => onSavingChange(true),
    onSuccess: async (confirmed) => {
      client.setQueryData(reviewOptions.queryKey, confirmed);
      await refreshMatching();
    },
    onError: () => {
      void resultReview.refetch();
      void client.invalidateQueries({ queryKey: salesQueryKeys.auction.all });
    },
    onSettled: () => onSavingChange(false),
  });
  const mutation = useMutation({
    mutationFn: () =>
      confirmMatchingContext({
        lotId: lotId!,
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
      setPicked(new Map());
      setNotice(
        `LOT #${lotId}에 ${receipt.confirmedCount ?? 0}건을 연결했습니다.`,
      );
      await refreshMatching();
    },
    onError: () => {
      void client.invalidateQueries({
        queryKey: salesQueryKeys.auction.all,
      });
    },
    onSettled: () => onSavingChange(false),
  });

  const valid =
    picked.size > 0 &&
    picked.size === results.length &&
    results.every(({ row, date }) => eligible(currentLot, row, date)) &&
    quantity <= (currentLot?.waiting ?? 0);

  function selectLot(next: number, key: string) {
    setFocus({ type: "lot", id: next, key });
    if (next === lotId) return;
    resultConfirmation.reset();
    mutation.reset();
    setNotice("");
    setDirectId(null);
    setPicked(new Map());
    setTarget({ id: next, key });
  }

  return (
    <>
      <div className="grid min-h-0 grid-cols-[minmax(0,1fr)_clamp(28px,8vw,100px)_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] max-[720px]:grid-cols-1 max-[720px]:grid-rows-2 max-[720px]:gap-2">
        <ShipmentLotPane
          groups={shipmentGroups}
          market={market}
          selectedId={lotId}
          referenceId={referenceId}
          viewport={lotViewport}
          navigation={shipmentWindow.navigation}
          onFocus={(id, key) => setFocus({ type: "lot", id, key })}
          highlighted={highlightedLots}
          boundaries={lines.boundaries.filter(({ side }) => side === "lot")}
          onJump={jump}
          onScroll={() => {
            lines.onScroll();
            shipmentWindow.onScroll();
          }}
          register={lines.register}
          pending={
            mutation.isPending ||
            resultConfirmation.isPending ||
            (directId !== null && !direct.isError)
          }
          candidates={candidates}
          canChooseCandidate={resultReview.data?.confirmable === true}
          onSelect={selectLot}
        />
        <MatchingConnectionLayer
          layerRef={lines.svg}
          positions={lines.positions}
        />
        <AuctionResultPane
          groups={auctionGroups}
          market={market}
          selected={pickedIds}
          focusedResultId={focus.type === "result" ? focus.id : undefined}
          links={links}
          viewport={resultViewport}
          navigation={resultWindow.navigation}
          onFocus={(id, key) => setFocus({ type: "result", id, key })}
          highlighted={highlightedResults}
          boundaries={lines.boundaries.filter(({ side }) => side === "result")}
          onJump={jump}
          onScroll={() => {
            lines.onScroll();
            resultWindow.onScroll();
          }}
          register={lines.register}
          canSelect={
            resultId == null
              ? (row, date) =>
                  !mutation.isPending &&
                  (directId === null || direct.isError) &&
                  row.resultId != null &&
                  (picked.has(row.resultId) ||
                    (picked.size < maxSelections &&
                      eligible(currentLot, row, date)))
              : undefined
          }
          onToggle={(row, date) => {
            const id = row.resultId;
            if (id == null) return;
            mutation.reset();
            setNotice("");
            setPicked((current) => {
              const next = new Map(current);
              if (!next.delete(id)) next.set(id, { row, date });
              return next;
            });
          }}
        />
      </div>
      {resultId != null ? (
        <CollectedResultMatchingActions
          key={`${resultReview.data?.observationId}/${resultReview.data?.correctionId}`}
          review={resultReview.data}
          selectedLotId={lotId}
          loading={resultReview.isPending}
          pending={resultConfirmation.isPending}
          error={
            resultConfirmation.error?.message ?? resultReview.error?.message
          }
          onConfirm={(confirmation) =>
            resultConfirmation.mutate({ id: resultId, confirmation })
          }
          onClose={onClose}
        />
      ) : (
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
            (picked.size === maxSelections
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
      )}
      {directId !== null && direct.data && (
        <AuctionResultDialog
          lot={direct.data}
          loading={loading}
          onClose={() => setDirectId(null)}
          onRestoreFocus={() => directTrigger.current?.focus()}
          onSubmit={async (payload) => {
            await onManualResult(directId, payload);
            setPicked(new Map());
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
