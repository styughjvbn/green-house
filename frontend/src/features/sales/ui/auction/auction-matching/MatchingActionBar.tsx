import { useId, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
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
  const over = lot != null && quantity > waiting;
  const busy = pending || directPending;
  const confirmDescription =
    lot && count > 0
      ? `LOT #${lot.lotId}에 결과 ${count}건 · ${formatAmount(quantity)}분 연결`
      : undefined;

  return (
    <footer
      aria-label="연결할 항목"
      className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-x-2.5 gap-y-1.5 rounded-lg border border-[#dfe5dc] bg-[#f7f9f6] px-3 py-2.5 min-[721px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] min-[721px]:gap-x-4"
    >
      <section aria-label="연결할 LOT" className="min-w-0">
        <h3 className="text-xs font-medium text-[#5c6960]">연결할 LOT</h3>
        {lot ? (
          <>
            <p className="mt-0.5 text-sm font-semibold break-words">
              LOT #{lot.lotId}
              {lot.variety && ` · ${lot.variety}`}
            </p>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-[#5c6960]">
              <span className="tabular-nums">
                연결 가능 {formatAmount(waiting)}분
              </span>
              <details>
                <summary className="cursor-pointer">LOT 상세</summary>
                <p className="tabular-nums">
                  출하 {formatAmount(lot.shipped)}분 · 판매{" "}
                  {formatAmount(lot.sold)}분 · 반환 {formatAmount(lot.returned)}
                  분
                  {count > 0 &&
                    !over &&
                    ` · 연결 후 ${formatAmount(waiting - quantity)}분`}
                </p>
              </details>
            </div>
          </>
        ) : (
          <p className="mt-0.5 text-sm text-[#68756c]">출하 LOT를 선택하세요</p>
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
      {(error || over) && (
        <p role="alert" className="col-span-full text-xs text-[#a64835]">
          {error ?? "선택 수량이 LOT 연결 가능 수량을 초과합니다."}
        </p>
      )}
      {notice && (
        <p role="status" className="col-span-full text-xs text-[#246b38]">
          {notice}
        </p>
      )}
    </footer>
  );
}
