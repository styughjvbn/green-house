import { useId, useState } from "react";
import { Button } from "@/shared/ui/primitives/button";
import type {
  CollectedAuctionConfirmation,
  CollectedAuctionReviewDetail,
} from "../collectedAuctionReviewQueries";
import { formatAmount } from "./matchingPaneStyles";

export function CollectedResultMatchingActions({
  review,
  selectedLotId,
  loading,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  review?: CollectedAuctionReviewDetail;
  selectedLotId: number | null;
  loading: boolean;
  pending: boolean;
  error?: string;
  onConfirm: (confirmation: CollectedAuctionConfirmation) => void;
  onClose: () => void;
}) {
  const splitId = useId();
  const [splitOpen, setSplitOpen] = useState(false);
  const [draft, setDraft] = useState<Record<number, string> | null>(null);
  const candidates = (review?.candidates ?? []).filter(
    (candidate): candidate is typeof candidate & { lotId: number } =>
      candidate.lotId != null,
  );
  const suggested = Object.fromEntries(
    (review?.suggested ?? []).flatMap(({ lotId, quantity }) =>
      lotId != null && quantity != null ? [[lotId, String(quantity)]] : [],
    ),
  );
  const suggestedCount = Object.keys(suggested).length;
  const requested = draft ?? suggested;
  const quantity = review?.values?.quantity;
  const selectedLot = candidates.find(({ lotId }) => lotId === selectedLotId);
  const linked = review?.allocations ?? [];
  const canSplit = candidates.length > 1 && linked.length === 0;
  const splitting = canSplit && splitOpen;
  const splitAllocations = candidates.flatMap(({ lotId }) => {
    const amount = Number(requested[lotId] ?? 0);
    return amount > 0 ? [{ lotId, quantity: amount }] : [];
  });
  const total = splitAllocations.reduce(
    (sum, allocation) => sum + allocation.quantity,
    0,
  );
  const splitValid =
    splitAllocations.length >= 2 &&
    total === quantity &&
    candidates.every(({ lotId, availableQuantity }) => {
      const amount = Number(requested[lotId] ?? 0);
      return (
        Number.isInteger(amount) &&
        amount >= 0 &&
        amount <= (availableQuantity ?? 0)
      );
    });
  const singleAllocation =
    selectedLot != null &&
    quantity != null &&
    quantity > 0 &&
    (selectedLot.availableQuantity ?? 0) >= quantity
      ? { lotId: selectedLot.lotId, quantity }
      : undefined;
  const canConfirm =
    review?.confirmable === true &&
    review.observationId != null &&
    (splitting ? splitValid : singleAllocation != null);

  function confirm() {
    const allocations = splitting
      ? splitAllocations
      : singleAllocation
        ? [singleAllocation]
        : [];
    if (!canConfirm || allocations.length === 0) return;
    onConfirm({
      observationId: review.observationId,
      correctionId: review.correctionId,
      allocations,
    });
  }

  return (
    <footer className="min-h-0 space-y-2 rounded-md border border-[#dfe5dc] bg-[#f7f9f6] px-3.5 py-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1">
          <p className="text-sm font-semibold">
            {review?.values?.auctionNumber ?? "선택한 경매 결과"} ·{" "}
            {formatAmount(quantity)}분
          </p>
          {loading ? (
            <p role="status">LOT 후보를 불러오는 중입니다.</p>
          ) : linked.length > 0 ? (
            <p role="status" className="text-[#246b38]">
              연결 완료 ·{" "}
              {linked
                .map(
                  ({ lotId, quantity }) =>
                    `LOT #${lotId} ${formatAmount(quantity)}분`,
                )
                .join(" · ")}
            </p>
          ) : (
            !error && (
              <p className="text-[#5c6960]">
                {candidates.length === 0
                  ? "연결할 LOT 후보가 없습니다."
                  : !review?.confirmable
                    ? "상세 패널에서 원문이나 정정값을 확인해 주세요."
                    : splitting
                      ? `배분 ${formatAmount(total)} / 결과 ${formatAmount(quantity)}분`
                      : selectedLot
                        ? `LOT #${selectedLot.lotId} · 연결 가능 ${formatAmount(selectedLot.availableQuantity)}분`
                        : "전량을 연결할 LOT를 선택해 주세요."}
              </p>
            )
          )}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          {canSplit && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-expanded={splitting}
              aria-controls={splitId}
              disabled={pending}
              onClick={() => setSplitOpen(!splitOpen)}
            >
              {splitting ? "배분 접기" : "여러 LOT로 나누기"}
              {!splitting &&
                suggestedCount > 1 &&
                ` · ${suggestedCount}개 LOT 배분 추천`}
            </Button>
          )}
          {linked.length === 0 && (
            <Button
              type="button"
              size="sm"
              disabled={!canConfirm || pending || loading}
              onClick={confirm}
            >
              {pending
                ? "연결 중…"
                : splitting
                  ? "배분 연결 확정"
                  : "연결 확정"}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={onClose}
          >
            닫기
          </Button>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {canSplit && (
        <div
          id={splitId}
          hidden={!splitting}
          className="max-h-[min(28dvh,12rem)] overflow-y-auto border-t border-[#dfe5dc]"
        >
          <ul className="divide-border divide-y">
            {candidates.map(
              ({
                lotId,
                varietyName,
                availableQuantity,
                shipmentDate,
                grade,
                normalizedGrade,
                auctionRound,
                gradeMatches,
              }) => (
                <li
                  key={lotId}
                  className="flex items-center justify-between gap-2 py-2"
                >
                  <div className="min-w-0">
                    <p className="font-medium">
                      LOT #{lotId}
                      {varietyName && ` · ${varietyName}`}
                      {suggested[lotId] && " · 추천"}
                    </p>
                    <p className="text-[#5c6960]">
                      {shipmentDate && `${shipmentDate} 출하 · `}연결 가능{" "}
                      {formatAmount(availableQuantity)}분
                      {grade && ` · 출하 규격 ${grade}`}
                      {normalizedGrade &&
                        normalizedGrade !== grade &&
                        ` · 비교용 ${normalizedGrade}`}
                      {auctionRound && ` · 출하 후 ${auctionRound}회차`}
                      {gradeMatches && " · 등급 일치"}
                    </p>
                  </div>
                  <label className="flex shrink-0 items-center gap-1">
                    배분
                    <input
                      aria-label={`LOT #${lotId} 배분 수량`}
                      type="number"
                      min={0}
                      max={availableQuantity}
                      value={requested[lotId] ?? ""}
                      disabled={pending}
                      onChange={(event) => {
                        const value = event.target.value;
                        setDraft((current) => ({
                          ...(current ?? suggested),
                          [lotId]: value,
                        }));
                      }}
                      className="border-input w-16 rounded border bg-white px-2 py-1.5"
                    />
                    분
                  </label>
                </li>
              ),
            )}
          </ul>
        </div>
      )}
    </footer>
  );
}
