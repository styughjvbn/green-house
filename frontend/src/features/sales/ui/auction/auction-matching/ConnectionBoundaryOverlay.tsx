import { ArrowDown, ArrowUp } from "lucide-react";
import type { ConnectionBoundary } from "./connectionGeometry";
import { formatAmount } from "./matchingPaneStyles";

export function ConnectionBoundaryOverlay({
  boundaries,
  onJump,
}: {
  boundaries: ConnectionBoundary[];
  onJump: (boundary: ConnectionBoundary) => void;
}) {
  return (["ABOVE", "BELOW"] as const).map((direction) => {
    const edge = boundaries.filter(
      (boundary) => boundary.direction === direction,
    );
    const first = edge[0];
    if (!first) return null;
    const above = direction === "ABOVE";
    const Arrow = above ? ArrowUp : ArrowDown;
    return (
      <div
        key={direction}
        className="absolute left-0 z-20 flex"
        style={{
          top: first.top,
          height: first.height,
          right: first.scrollbarWidth,
        }}
      >
        {edge.map((boundary) => {
          const selected = boundary.source === "selection";
          const target = boundary.side === "lot" ? "출하 품목" : "결과";
          const location =
            boundary.kind === "batch"
              ? above
                ? "이전 목록에"
                : "다음 목록에"
              : boundary.kind === "collapsed"
                ? "접힌 묶음에"
                : above
                  ? "위에"
                  : "아래에";
          const label = `${location} ${selected ? "선택한" : "연결된"} ${target} ${formatAmount(boundary.count)}건`;
          return (
            <button
              key={boundary.source}
              type="button"
              title={label}
              className={`flex min-w-0 flex-1 items-center justify-between gap-2 overflow-hidden border-y px-2 text-left text-xs font-semibold focus-visible:ring-2 focus-visible:ring-inset ${selected ? "border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 focus-visible:ring-blue-600" : "border-[#bbd9bf] bg-success-soft text-[#246b38] hover:bg-[#d9efdb] focus-visible:ring-primary"}`}
              onClick={() => onJump(boundary)}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <Arrow size={14} aria-hidden="true" className="shrink-0" />
                <span className="truncate">{label}</span>
              </span>
              <span className="shrink-0">이동</span>
            </button>
          );
        })}
      </div>
    );
  });
}
