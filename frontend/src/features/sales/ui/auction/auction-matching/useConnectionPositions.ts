import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { MatchingConnection } from "./auctionMatchingQueries";

export type Side = "lot" | "result";
export type RegisterMatchingRow = (
  side: Side,
  id: number,
  node: HTMLTableRowElement | null,
) => void;

export type VisibleConnection = {
  key: string;
  from: number;
  to: number;
  right: number;
  selected: boolean;
  draft: boolean;
};

export function useConnectionPositions(
  saved: MatchingConnection[],
  lotId: number,
  selectedResults: ReadonlySet<number>,
) {
  const svg = useRef<SVGSVGElement>(null);
  const lotViewport = useRef<HTMLDivElement>(null);
  const resultViewport = useRef<HTMLDivElement>(null);
  const rows = useRef({
    lot: new Map<number, HTMLTableRowElement>(),
    result: new Map<number, HTMLTableRowElement>(),
  });
  const measure = useRef<() => void>(() => {});
  const frame = useRef<number | null>(null);
  const [positions, setPositions] = useState<VisibleConnection[]>([]);

  const schedule = useCallback(() => {
    if (frame.current != null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      measure.current();
    });
  }, []);

  const register = useCallback<RegisterMatchingRow>(
    (side, id, node) => {
      if (node) rows.current[side].set(id, node);
      else rows.current[side].delete(id);
      schedule();
    },
    [schedule],
  );

  useLayoutEffect(() => {
    const layer = svg.current;
    const left = lotViewport.current;
    const right = resultViewport.current;
    if (!layer || !left || !right) return;

    measure.current = () => {
      const origin = layer.getBoundingClientRect();
      const leftClip = left.getBoundingClientRect();
      const rightClip = right.getBoundingClientRect();
      const leftTop = Math.max(
        leftClip.top,
        left.querySelector("thead")?.getBoundingClientRect().bottom ?? 0,
      );
      const rightTop = Math.max(
        rightClip.top,
        right.querySelector("thead")?.getBoundingClientRect().bottom ?? 0,
      );
      const visible: VisibleConnection[] = [];
      const add = (startId: number, endId: number, draft: boolean) => {
        const start = rows.current.lot.get(startId)?.getBoundingClientRect();
        const end = rows.current.result.get(endId)?.getBoundingClientRect();
        if (!start || !end || !start.height || !end.height) return;
        const from = start.top + start.height / 2;
        const to = end.top + end.height / 2;
        if (
          from < leftTop ||
          from > leftClip.bottom ||
          to < rightTop ||
          to > rightClip.bottom
        )
          return;
        visible.push({
          key: `${startId}-${endId}-${draft}`,
          from: from - origin.top,
          to: to - origin.top,
          right: Math.max(4, origin.width - 4),
          selected: startId === lotId,
          draft,
        });
      };
      for (const edge of saved) {
        if (edge.lotId != null && edge.collectedResultId != null)
          add(edge.lotId, edge.collectedResultId, false);
      }
      for (const resultId of selectedResults) add(lotId, resultId, true);
      setPositions((previous) =>
        previous.length === visible.length &&
        previous.every((old, index) => {
          const next = visible[index];
          return (
            old.key === next.key &&
            old.from === next.from &&
            old.to === next.to &&
            old.right === next.right &&
            old.selected === next.selected
          );
        })
          ? previous
          : visible,
      );
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(layer);
    observer.observe(left);
    observer.observe(right);
    if (left.firstElementChild) observer.observe(left.firstElementChild);
    if (right.firstElementChild) observer.observe(right.firstElementChild);
    schedule();
    return () => {
      observer.disconnect();
      if (frame.current != null) cancelAnimationFrame(frame.current);
      frame.current = null;
    };
  }, [lotId, saved, schedule, selectedResults]);

  return {
    svg,
    lotViewport,
    resultViewport,
    register,
    positions,
    onScroll: schedule,
  };
}
