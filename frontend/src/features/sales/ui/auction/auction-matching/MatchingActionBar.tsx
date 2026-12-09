import { useId, type ReactNode } from "react";
import { ArrowLeft, CircleAlert, Info } from "lucide-react";
import type { AuctionLot } from "@/entities/farm/types";
import { Button } from "@/shared/ui/primitives/button";
import type { MatchingLot } from "./auctionMatchingQueries";
import { formatAmount } from "./matchingPaneStyles";

export function MatchingActionBar({
  lot,
  lotDetail,
  historyUnavailable,
  resultNumber,
  count,
  quantity,
  amount,
  pending,
  error,
  notice,
  valid,
  directPending,
  manualAction,
  onConfirm,
}: {
  lot?: MatchingLot;
  lotDetail?: Pick<AuctionLot, "attempts" | "failedCount">;
  historyUnavailable: boolean;
  resultNumber?: string;
  count: number;
  quantity: number;
  amount: number;
  pending: boolean;
  error?: string;
  notice?: string;
  valid: boolean;
  directPending: boolean;
  manualAction: ReactNode;
  onConfirm: () => void;
}) {
  const confirmDescriptionId = useId();
  const waiting = lot?.waiting;
  const lastRound = lotDetail?.attempts.reduce(
    (latest, attempt) =>
      attempt.attemptStatus === "RETURN_INFERRED"
        ? latest
        : Math.max(latest, attempt.attemptNo),
    0,
  );
  const quantityComparison =
    waiting == null || count === 0
      ? undefined
      : quantity === waiting
        ? { color: "text-green-700", label: "대기 수량과 같음" }
        : quantity > waiting
          ? { color: "text-red-700", label: "대기 수량보다 많음" }
          : { color: "text-yellow-700", label: "대기 수량보다 적음" };
  const message = error ?? notice;
  const MessageIcon = error ? CircleAlert : Info;
  const busy = pending || directPending;
  const confirmDescription =
    lot && count > 0
      ? `출하 품목 #${lot.lotId}에 결과 ${count}건 · ${formatAmount(quantity)}분 연결`
      : undefined;

  return (
    <footer
      aria-label="연결할 항목"
      className="relative grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-x-2.5 gap-y-1.5 rounded-lg border border-[#dfe5dc] bg-[#f7f9f6] px-3 py-2.5 min-[721px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] min-[721px]:gap-x-4"
    >
      <section aria-label="연결할 출하 품목" className="min-w-0">
        <h3 className="text-xs font-medium text-[#5c6960]">연결할 출하 품목</h3>
        {lot ? (
          <>
            <p className="mt-0.5 text-sm font-semibold break-words">
              출하 품목 #{lot.lotId}
              {lot.variety && ` · ${lot.variety}`}
              {" · 대기 "}
              <span className={quantityComparison?.color}>
                {formatAmount(waiting)}분
              </span>
            </p>
            <p className="text-xs text-[#5c6960] tabular-nums">
              {lotDetail
                ? `${lastRound ? `경매 ${formatAmount(lastRound)}회차까지 진행` : "경매 이력 없음"} · 유찰 ${formatAmount(lotDetail.failedCount)}회`
                : historyUnavailable
                  ? "경매 이력을 불러오지 못했습니다"
                  : "경매 이력 조회 중…"}
            </p>
          </>
        ) : (
          <p className="mt-0.5 text-sm text-[#68756c]">
            출하 품목을 선택하세요
          </p>
        )}
      </section>
      <ArrowLeft size={18} aria-hidden="true" className="mt-4 text-[#7c8a7f]" />
      <section aria-label="연결할 경매 결과" className="min-w-0">
        <h3 className="text-xs font-medium text-[#5c6960]">연결할 경매 결과</h3>
        {count > 0 ? (
          <>
            <p className="mt-0.5 text-sm font-semibold break-words tabular-nums">
              {count === 1 && resultNumber ? resultNumber : `결과 ${count}건`} ·{" "}
              <span className={quantityComparison?.color}>
                {formatAmount(quantity)}분
              </span>
              {quantityComparison && (
                <span className="sr-only"> ({quantityComparison.label})</span>
              )}
            </p>
            <p className="text-xs text-[#5c6960] tabular-nums">
              {formatAmount(amount)}원
            </p>
          </>
        ) : (
          <p className="mt-0.5 text-sm text-[#68756c]">
            경매 결과를 선택하세요
          </p>
        )}
      </section>
      <div className="col-span-full flex items-center gap-2 justify-self-end min-[721px]:col-span-1 min-[721px]:mt-2">
        {manualAction}
        <Button
          type="button"
          size="sm"
          aria-describedby={
            confirmDescription ? confirmDescriptionId : undefined
          }
          disabled={busy || !valid}
          onClick={onConfirm}
        >
          {pending ? "연결 중…" : "연결 확정"}
        </Button>
      </div>
      {confirmDescription && (
        <span id={confirmDescriptionId} className="sr-only">
          {confirmDescription}
        </span>
      )}
      {message && (
        <p
          role={error ? "alert" : "status"}
          className={`pointer-events-none absolute right-0 bottom-full z-20 mb-2 flex w-max max-w-full items-start gap-2 rounded-md border px-3 py-2 text-xs leading-5 break-words shadow-sm ${error ? "border-amber-300 bg-amber-50 text-amber-950" : "border-emerald-200 bg-emerald-50 text-emerald-950"}`}
        >
          <MessageIcon
            size={14}
            aria-hidden="true"
            className="mt-0.5 shrink-0"
          />
          <span className="min-w-0">{message}</span>
        </p>
      )}
    </footer>
  );
}
