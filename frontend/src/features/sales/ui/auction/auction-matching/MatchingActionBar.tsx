import { useId, type ReactNode } from "react";
import { CircleAlert, Info, Link2 } from "lucide-react";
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
      className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-x-2.5 gap-y-1 rounded-lg border border-border bg-[#f7f9f6] px-3 py-1.5 min-[721px]:grid-cols-[minmax(0,1.65fr)_auto_minmax(0,0.75fr)_clamp(14rem,31%,22rem)] min-[721px]:gap-x-4"
    >
      <section aria-label="연결할 출하 품목" className="min-w-0">
        <h3 className="text-xs font-medium text-[#5c6960]">연결할 출하 품목</h3>
        {lot ? (
          <>
            <p className="text-sm leading-5 font-semibold break-words">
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
          <p className="mt-0.5 text-sm text-muted-foreground">
            출하 품목을 선택하세요
          </p>
        )}
      </section>
      <Link2 size={18} aria-hidden="true" className="mt-4 text-[#7c8a7f]" />
      <section aria-label="연결할 경매 결과" className="min-w-0">
        <h3 className="text-xs font-medium text-[#5c6960]">연결할 경매 결과</h3>
        {count > 0 ? (
          <>
            <p className="text-sm leading-5 font-semibold break-words tabular-nums">
              {count === 1 && resultNumber ? resultNumber : `결과 ${count}건`} ·{" "}
              <span className={quantityComparison?.color}>
                {formatAmount(quantity)}분
              </span>
              {quantityComparison && (
                <span className="sr-only"> ({quantityComparison.label})</span>
              )}
            </p>
            <p className="text-xs text-[#5c6960] tabular-nums">
              {formatAmount(amount)}
            </p>
          </>
        ) : (
          <p className="mt-0.5 text-sm text-muted-foreground">
            경매 결과를 선택하세요
          </p>
        )}
      </section>
      <div className="col-span-full flex min-h-[52px] min-w-0 flex-col gap-0.5 self-stretch min-[721px]:col-span-1">
        {message && (
          <p
            role={error ? "alert" : "status"}
            title={message}
            className={`flex h-[22px] shrink-0 items-center gap-1 rounded-md border px-1.5 text-xs leading-4 ${error ? "border-amber-300 bg-amber-50 text-amber-950" : "border-emerald-200 bg-emerald-50 text-emerald-950"}`}
          >
            <MessageIcon size={12} aria-hidden="true" className="shrink-0" />
            <span className="min-w-0 truncate">{message}</span>
          </p>
        )}
        <div className="mt-auto flex items-center justify-end gap-2 only:my-auto">
          {manualAction}
          <Button
            type="button"
            size="sm"
            className="h-7 px-2.5"
            aria-describedby={
              confirmDescription ? confirmDescriptionId : undefined
            }
            disabled={busy || !valid}
            onClick={onConfirm}
          >
            {pending ? "연결 중…" : "연결 확정"}
          </Button>
        </div>
      </div>
      {confirmDescription && (
        <span id={confirmDescriptionId} className="sr-only">
          {confirmDescription}
        </span>
      )}
    </footer>
  );
}
