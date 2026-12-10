import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import type { AuctionResultFormPayload } from "../../../api/types";
import { getAuctionLot } from "../../../api/salesApi";
import { matchingSelectionMessage } from "../../../lib/matchingSelectionMessage";
import { salesQueryKeys } from "../../../model/salesQueryKeys";
import { AuctionResultDialog } from "../AuctionResultDialog";
import {
  collectedAuctionReviewOptions,
  confirmCollectedAuctionResult,
  type CollectedAuctionConfirmation,
} from "../collectedAuctionReviewQueries";
import { AuctionResultPane } from "./AuctionResultPane";
import { MatchingActionBar } from "./MatchingActionBar";
import { MatchingConnectionLayer } from "./MatchingConnectionLayer";
import { ShipmentLotPane } from "./ShipmentLotPane";
import {
  confirmMatchingContext,
  matchingBatchOptions,
  matchingSelectionCheckOptions,
  shipmentKey,
  resultKey,
  type FocusedItem,
  type MatchingConnection,
  type MatchingResult,
} from "./auctionMatchingQueries";
import { formatAmount, type LotCandidateLabel } from "./matchingPaneStyles";
import { useConnectionPositions } from "./useConnectionPositions";
import { useMatchingBatches } from "./useMatchingBatches";
import type { ConnectionBoundary } from "./connectionGeometry";

const emptyConnections: MatchingConnection[] = [];

type DatedFocus = FocusedItem & { key: string };
type PickedResult = { row: MatchingResult; date: string; key: string };

export function MatchingWorkspace({
  marketId,
  market,
  initialDate,
  initialGroup,
  initialFocus,
  preferredShipment,
  maxSelections,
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
  const [initialResultId, setInitialResultId] = useState(
    initialFocus.type === "result" ? initialFocus.id : undefined,
  );
  const [picked, setPicked] = useState(() => new Map<number, PickedResult>());
  const [notice, setNotice] = useState("");
  // 이번 버전은 직접 입력 진입을 막아 두었으므로(하단 manualAction TODO) directId는 항상 null이다.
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
  const cachedAuctionGroups =
    resultWindow.pages?.flatMap(({ auctionGroups }) => auctionGroups ?? []) ??
    [];
  const auctionGroups = cachedAuctionGroups.filter(({ auctionDate, round }) =>
    auctionKeys.has(resultKey(auctionDate ?? "", round)),
  );
  if (initialResultId != null) {
    const initialGroup = cachedAuctionGroups.find(({ results }) =>
      results?.some(({ resultId }) => resultId === initialResultId),
    );
    const row = initialGroup?.results?.find(
      ({ resultId }) => resultId === initialResultId,
    );
    const date = initialGroup?.auctionDate;
    if (row && date) {
      setInitialResultId(undefined);
      if (row.selectable)
        setPicked(
          new Map(picked).set(initialResultId, {
            row,
            date,
            key: resultKey(date, initialGroup?.round),
          }),
        );
    }
  }
  const targetInWindow = cachedShipmentGroups.some(({ lots }) =>
    lots?.some((lot) => lot.lotId === lotId),
  );
  const targetBatch = useQuery({
    ...matchingBatchOptions("lot", marketId, target?.key ?? initialKey),
    enabled: target !== null && !targetInWindow,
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
  const single = results.length === 1 ? results[0].row : undefined;
  const resultId = single?.resultId;
  const reviewOptions = collectedAuctionReviewOptions(resultId);
  const resultReview = useQuery(reviewOptions);
  const review = resultReview.data;
  const reviewMatches =
    review?.observationId != null &&
    review.observationId === single?.observationId &&
    (review.correctionId ?? null) === (single?.correctionId ?? null);
  const candidates = new Map<number, LotCandidateLabel>();
  for (const { lotId } of review?.candidates ?? []) {
    if (lotId != null) candidates.set(lotId, "후보");
  }
  for (const { lotId } of review?.suggested ?? []) {
    if (lotId != null && candidates.has(lotId)) candidates.set(lotId, "추천");
  }
  const candidate =
    reviewMatches && review?.confirmable
      ? review.candidates?.find((entry) => entry.lotId === lotId)
      : undefined;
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
  const lines = useConnectionPositions(connections, target, picked, focus, {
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
    if (boundary.source === "selection") {
      if (boundary.side === "lot" && target?.id === boundary.targetId) {
        shipmentWindow.jump(target.key, target.id);
      } else if (boundary.side === "result") {
        const result = picked.get(boundary.targetId);
        if (result) resultWindow.jump(result.key, boundary.targetId);
      }
      return;
    }
    const edge = (boundary.side === "lot" ? byLot : links).get(
      boundary.targetId,
    )?.[0];
    if (!edge) return;
    if (boundary.side === "lot" && edge.shipmentDate && edge.shipmentId != null)
      shipmentWindow.jump(
        shipmentKey(edge.shipmentDate, edge.shipmentId),
        boundary.targetId,
      );
    if (boundary.side === "result" && edge.auctionDate)
      resultWindow.jump(
        resultKey(edge.auctionDate, edge.auctionRound),
        boundary.targetId,
      );
  }

  const lotDetailId = directId ?? lotId;
  const lotDetail = useQuery({
    queryKey: salesQueryKeys.auction.lot(lotDetailId ?? 0),
    queryFn: ({ signal }) => getAuctionLot(lotDetailId!, signal),
    enabled: lotDetailId != null,
  });

  async function refreshMatching() {
    await Promise.all([
      client.invalidateQueries({ queryKey: salesQueryKeys.auction.all }),
      client.invalidateQueries({ queryKey: salesQueryKeys.slips.all }),
      ...[
        salesQueryKeys.collectedResults.groups,
        salesQueryKeys.collectedResults.rows,
        salesQueryKeys.collectedResults.reviews,
        salesQueryKeys.collectedResults.matchPreview,
      ].map((queryKey) => client.invalidateQueries({ queryKey })),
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
    onMutate: () => {
      setNotice("");
      onSavingChange(true);
    },
    onSuccess: async (confirmed, { id, confirmation }) => {
      client.setQueryData(
        collectedAuctionReviewOptions(id).queryKey,
        confirmed,
      );
      setPicked(new Map());
      setNotice(
        confirmation.allocations.length === 1
          ? `#${confirmation.allocations[0].lotId} · 1건 연결 완료`
          : `${confirmation.allocations.length}개 품목 · ${formatAmount(confirmed.values?.quantity)}분 배분 완료`,
      );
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
      setNotice(`#${lotId} · ${receipt.confirmedCount ?? 0}건 연결 완료`);
      await refreshMatching();
    },
    onError: () => {
      void client.invalidateQueries({
        queryKey: salesQueryKeys.auction.all,
      });
    },
    onSettled: () => onSavingChange(false),
  });

  const selectionCheck = useQuery(
    matchingSelectionCheckOptions(
      lotId,
      results.flatMap(({ row }) =>
        row.resultId == null ? [] : [row.resultId],
      ),
    ),
  );
  const reviewStale = !!review && !reviewMatches;
  const valid =
    !(resultId != null && resultReview.isPending) &&
    !reviewStale &&
    (candidate
      ? quantity > 0 && quantity <= (candidate.availableQuantity ?? 0)
      : selectionCheck.data?.confirmable === true);
  const pending = mutation.isPending || resultConfirmation.isPending;
  const directBusy = directId !== null && !lotDetail.isError;
  const selectionError = reviewStale
    ? "결과 변경됨 · 다시 선택하세요"
    : candidate
      ? undefined
      : selectionCheck.error?.message;
  const selectionNotice = (() => {
    if (
      valid ||
      reviewStale ||
      !currentLot ||
      picked.size === 0 ||
      (resultId != null && resultReview.isPending)
    )
      return;
    if (candidate) {
      const available = candidate.availableQuantity ?? 0;
      return quantity > available
        ? `연결 가능 수량 ${formatAmount(quantity - available)}분 초과`
        : undefined;
    }
    return matchingSelectionMessage(selectionCheck.data);
  })();

  function confirmSelection() {
    if (!valid || pending || directBusy) return;
    setDirectId(null);
    if (candidate && resultId != null && lotId != null && single) {
      resultConfirmation.mutate({
        id: resultId,
        confirmation: {
          observationId: single.observationId,
          correctionId: single.correctionId,
          allocations: [{ lotId, quantity }],
        },
      });
    } else {
      mutation.mutate();
    }
  }

  function selectLot(next: number, key: string) {
    setFocus({ type: "lot", id: next, key });
    if (next === lotId) return;
    resultConfirmation.reset();
    mutation.reset();
    setNotice("");
    setDirectId(null);
    setTarget({ id: next, key });
  }

  return (
    <>
      <div className="grid min-h-0 grid-cols-[minmax(0,1fr)_clamp(28px,8vw,100px)_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] max-[720px]:grid-cols-1 max-[720px]:grid-rows-2 max-[720px]:gap-2">
        <ShipmentLotPane
          groups={shipmentGroups}
          market={market}
          selectedId={lotId}
          viewport={lotViewport}
          navigation={shipmentWindow.navigation}
          highlighted={highlightedLots}
          boundaries={lines.boundaries.filter(({ side }) => side === "lot")}
          onJump={jump}
          onScroll={() => {
            lines.onScroll();
            shipmentWindow.onScroll();
          }}
          register={lines.register}
          pending={pending || directBusy}
          candidates={candidates}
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
          canSelect={(row) =>
            !pending &&
            !directBusy &&
            row.resultId != null &&
            (picked.has(row.resultId) ||
              (picked.size < maxSelections && row.selectable === true))
          }
          onToggle={(row, date, key) => {
            const id = row.resultId;
            if (id == null) return;
            resultConfirmation.reset();
            mutation.reset();
            setNotice("");
            setPicked((current) => {
              const next = new Map(current);
              if (!next.delete(id)) next.set(id, { row, date, key });
              return next;
            });
          }}
        />
      </div>
      <MatchingActionBar
        lot={currentLot}
        lotDetail={lotDetail.data}
        historyUnavailable={lotDetail.isError}
        resultNumber={single?.auctionNumber}
        count={picked.size}
        quantity={quantity}
        amount={amount}
        pending={pending}
        valid={valid}
        directPending={directBusy}
        error={
          resultConfirmation.error?.message ??
          mutation.error?.message ??
          (directId !== null ? lotDetail.error?.message : undefined) ??
          selectionError
        }
        notice={
          notice ||
          selectionNotice ||
          (picked.size === maxSelections
            ? `최대 ${picked.size}건 선택 가능`
            : undefined)
        }
        manualAction={
          /* TODO: 직접 입력 방식을 정리한 뒤 매칭 하단의 진입 버튼을 복구한다.
          <button
            ref={directTrigger}
            type="button"
            className={toolButton}
            disabled={!currentLot || pending || directBusy}
            onClick={() => {
              resultConfirmation.reset();
              mutation.reset();
              setDirectId(lotId);
              void lotDetail.refetch({ cancelRefetch: false });
            }}
          >
            {directId !== null && lotDetail.isPending
              ? "출하 품목 조회 중…"
              : "직접 입력"}
          </button>
          */
          null
        }
        onConfirm={confirmSelection}
      />
      {/* TODO: 분할 배분 UX를 재검토한 뒤 출하 품목 요약의 진입 버튼과 다이얼로그를 연결한다.
        <button type="button" onClick={() => setSplitOpen(true)}>
          여러 품목으로 나누기
        </button>
        {splitOpen && resultId != null && (
          <ResultSplitAllocationDialog
            review={review}
            resultNumber={single?.auctionNumber}
            confirmable={reviewMatches && review?.confirmable === true && candidates.size > 1}
            pending={resultConfirmation.isPending}
            error={resultConfirmation.error?.message}
            onClose={() => setSplitOpen(false)}
            onRestoreFocus={() => resultViewport.current?.focus()}
            onConfirm={(confirmation) => resultConfirmation.mutate({ id: resultId, confirmation })}
          />
        )}
      */}
      {directId !== null && lotDetail.data && (
        <AuctionResultDialog
          lot={lotDetail.data}
          loading={loading}
          onClose={() => setDirectId(null)}
          onRestoreFocus={() => directTrigger.current?.focus()}
          onSubmit={async (payload) => {
            await onManualResult(directId, payload);
            setPicked(new Map());
            setNotice(`#${directId} · 직접 입력 완료`);
          }}
        />
      )}
    </>
  );
}
