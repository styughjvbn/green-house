import type { Ref } from "react";
import type { MatchingLot } from "./auctionMatchingQueries";
import { formatAmount, toolButton } from "./matchingPaneStyles";

export function MatchingActionBar({
  lot,
  count,
  quantity,
  amount,
  pending,
  error,
  notice,
  valid,
  directPending,
  onConfirm,
  onClose,
  onDirect,
  directTrigger,
}: {
  lot?: MatchingLot;
  count: number;
  quantity: number;
  amount: number;
  pending: boolean;
  error?: string;
  notice?: string;
  valid: boolean;
  directPending: boolean;
  onConfirm: () => void;
  onClose: () => void;
  onDirect: () => void;
  directTrigger: Ref<HTMLButtonElement>;
}) {
  const waiting = lot?.waiting ?? 0;
  const over = quantity > waiting;
  return (
    <footer className="flex min-h-[90px] shrink-0 flex-wrap items-center justify-between gap-3 rounded-md border border-[#dfe5dc] bg-[#f7f9f6] px-3.5 py-2.5">
      <div className="min-w-0 space-y-1 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <strong className="text-sm">
            {lot ? `LOT #${lot.lotId} · ${lot.variety}` : "LOT 선택"}
          </strong>
          {lot && (
            <details className="text-[#5c6960]">
              <summary className="cursor-pointer">LOT 상세</summary>
              출하 {formatAmount(lot.shipped)}분 · 판매 {formatAmount(lot.sold)}
              분 · 반환 {formatAmount(lot.returned)}분
            </details>
          )}
        </div>
        <p className="text-[13px] text-[#435047]">
          대기 {formatAmount(waiting)}분 · 선택{" "}
          <strong className={over ? "text-[#a64835]" : "text-[#17251b]"}>
            {formatAmount(quantity)}분
          </strong>{" "}
          · 연결 후 {formatAmount(Math.max(0, waiting - quantity))}분 ·{" "}
          <strong className="text-[#17251b]">{formatAmount(amount)}원</strong>
        </p>
        {(error || over) && (
          <p role="alert" className="text-[#a64835]">
            {error ?? "선택 수량이 LOT 대기 수량을 초과합니다."}
          </p>
        )}
        {notice && (
          <p role="status" className="text-[#246b38]">
            {notice}
          </p>
        )}
      </div>
      <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">
        <button
          ref={directTrigger}
          type="button"
          className={toolButton}
          disabled={!lot || pending || directPending}
          onClick={onDirect}
        >
          {directPending ? "LOT 조회 중…" : "직접 입력"}
        </button>
        <button
          type="button"
          className="rounded bg-[#159447] px-3 py-1.5 text-sm font-bold text-white hover:bg-[#117d3c] disabled:opacity-50"
          disabled={!valid || pending || directPending}
          onClick={onConfirm}
        >
          {pending ? "연결 중…" : count ? `${count}건 연결 확정` : "연결 확정"}
        </button>
        <button
          type="button"
          className={toolButton}
          disabled={pending}
          onClick={onClose}
        >
          닫기
        </button>
      </div>
    </footer>
  );
}
