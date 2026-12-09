import { useId, type ReactNode } from "react";
import { ArrowLeft, CircleAlert, Info } from "lucide-react";
import { Button } from "@/shared/ui/primitives/button";
import type { MatchingLot } from "./auctionMatchingQueries";
import { formatAmount } from "./matchingPaneStyles";

export function MatchingActionBar({
  lot,
  available,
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
  available?: number;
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
  const waiting = available ?? lot?.waiting ?? 0;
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
            </p>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-[#5c6960]">
              <span className="tabular-nums">
                연결 가능 {formatAmount(waiting)}분
              </span>
              <details>
                <summary className="cursor-pointer">출하 품목 상세</summary>
                <p className="tabular-nums">
                  출하 {formatAmount(lot.shipped)}분 · 판매{" "}
                  {formatAmount(lot.sold)}분 · 반환 {formatAmount(lot.returned)}
                  분
                  {count > 0 &&
                    quantity <= waiting &&
                    ` · 연결 후 ${formatAmount(waiting - quantity)}분`}
                </p>
              </details>
            </div>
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
              {formatAmount(quantity)}분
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
