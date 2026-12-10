import { useState, type FormEvent } from "react";
import { Button } from "@/shared/ui/primitives/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/ui/primitives/dialog";
import type {
  CollectedAuctionConfirmation,
  CollectedAuctionReviewDetail,
} from "../collectedAuctionReviewQueries";
import { formatAmount } from "./matchingPaneStyles";

/**
 * 의도적으로 미연결 상태다. 분할 배분 UX를 재검토할 때까지 어디에서도 렌더링하지 않는다.
 * 진입 버튼과 연결 코드는 AuctionMatchingDialog의 분할 배분 TODO 주석에 보관한다.
 */
export function ResultSplitAllocationDialog({
  review,
  resultNumber,
  confirmable,
  pending,
  error,
  onClose,
  onRestoreFocus,
  onConfirm,
}: {
  review?: CollectedAuctionReviewDetail;
  resultNumber?: string;
  confirmable: boolean;
  pending: boolean;
  error?: string;
  onClose: () => void;
  onRestoreFocus: () => void;
  onConfirm: (confirmation: CollectedAuctionConfirmation) => void;
}) {
  const version = `${review?.observationId}/${review?.correctionId}`;
  const [draft, setDraft] = useState<{
    version: string;
    amounts: Record<number, string>;
  } | null>(null);
  const candidates = (review?.candidates ?? []).filter(
    (candidate): candidate is typeof candidate & { lotId: number } =>
      candidate.lotId != null,
  );
  const recommended = Object.fromEntries(
    (review?.suggested ?? []).flatMap(({ lotId, quantity }) =>
      lotId != null && quantity != null ? [[lotId, String(quantity)]] : [],
    ),
  );
  const requested = draft?.version === version ? draft.amounts : recommended;
  const allocations = candidates.flatMap(({ lotId }) => {
    const quantity = Number(requested[lotId] ?? 0);
    return quantity > 0 ? [{ lotId, quantity }] : [];
  });
  const allocated = allocations.reduce(
    (sum, allocation) => sum + allocation.quantity,
    0,
  );
  const quantity = review?.values?.quantity;
  const valid =
    confirmable &&
    review?.observationId != null &&
    allocations.length >= 2 &&
    allocated === quantity &&
    candidates.every(({ lotId, availableQuantity }) => {
      const quantity = Number(requested[lotId] ?? 0);
      return (
        Number.isInteger(quantity) &&
        quantity >= 0 &&
        quantity <= (availableQuantity ?? 0)
      );
    });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || pending) return;
    onConfirm({
      observationId: review.observationId,
      correctionId: review.correctionId,
      allocations,
    });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        overlayClassName="z-[1010]"
        className="z-[1011] flex max-h-[calc(100dvh-2rem)] max-w-lg flex-col rounded-lg border border-[#dfe5dc] bg-white"
        onPointerDownOutside={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onRestoreFocus();
        }}
      >
        <header className="space-y-1 border-b border-[#dfe5dc] px-4 py-3">
          <DialogTitle className="font-semibold">
            여러 품목으로 나누기
          </DialogTitle>
          <DialogDescription className="text-muted-foreground text-sm">
            {resultNumber && `${resultNumber} · `}경매 결과{" "}
            {formatAmount(quantity)}분
          </DialogDescription>
        </header>
        <form className="flex min-h-0 flex-col" onSubmit={submit}>
          <div className="min-h-0 overflow-y-auto px-4 text-xs">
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
                        출하 품목 #{lotId}
                        {varietyName && ` · ${varietyName}`}
                        {recommended[lotId] && " · 추천"}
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
                        aria-label={`출하 품목 #${lotId} 배분 수량`}
                        type="number"
                        min={0}
                        max={availableQuantity}
                        value={requested[lotId] ?? ""}
                        disabled={pending}
                        onChange={(event) => {
                          const value = event.target.value;
                          setDraft((current) => ({
                            version,
                            amounts: {
                              ...(current?.version === version
                                ? current.amounts
                                : recommended),
                              [lotId]: value,
                            },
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
          <footer className="space-y-2 border-t border-[#dfe5dc] px-4 py-3">
            {(error || !confirmable) && (
              <p role="alert" className="text-destructive text-sm">
                {error ??
                  "경매 결과나 후보가 변경되었습니다. 선택을 다시 확인해 주세요."}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold tabular-nums">
                배분 {formatAmount(allocated)} / {formatAmount(quantity)}분
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={onClose}
                >
                  취소
                </Button>
                <Button type="submit" size="sm" disabled={!valid || pending}>
                  {pending ? "연결 중…" : "배분 확정"}
                </Button>
              </div>
            </div>
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  );
}
