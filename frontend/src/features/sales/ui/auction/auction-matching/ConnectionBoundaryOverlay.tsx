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
  return boundaries.map((boundary) => {
    const above = boundary.direction === "ABOVE";
    const Arrow = above ? ArrowUp : ArrowDown;
    const target = boundary.side === "lot" ? "출하 품목" : "결과";
    return (
      <button
        key={boundary.direction}
        type="button"
        className="absolute left-0 z-20 flex items-center justify-between gap-2 overflow-hidden border-y border-[#bbd9bf] bg-[#eaf7eb] px-2 text-left text-xs font-semibold text-[#246b38] hover:bg-[#d9efdb] focus-visible:ring-2 focus-visible:ring-[#159447] focus-visible:ring-inset"
        style={{
          top: boundary.top,
          height: boundary.height,
          right: boundary.scrollbarWidth,
        }}
        onClick={() => onJump(boundary)}
      >
        <span className="flex items-center gap-1.5">
          <Arrow size={14} aria-hidden="true" />
          {boundary.kind === "batch"
            ? above
              ? "이전 목록에"
              : "다음 목록에"
            : boundary.kind === "collapsed"
              ? "접힌 묶음에"
              : above
                ? "위에"
                : "아래에"}{" "}
          연결된 {target} {formatAmount(boundary.count)}건
        </span>
        <span>이동</span>
      </button>
    );
  });
}
