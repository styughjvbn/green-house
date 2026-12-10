import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  shipmentKey,
  resultKey,
  type FocusedItem,
  type MatchingConnection,
} from "./auctionMatchingQueries";

import {
  connectionLayout,
  selectionBoundaries,
  viewportBounds,
  type MeasuredConnection,
  type MeasuredSelection,
  type Side,
} from "./connectionGeometry";
export type RegisterMatchingRow = (
  side: Side,
  id: number,
  node: HTMLTableRowElement | null,
) => void;

type WindowBounds = {
  viewport: RefObject<HTMLDivElement | null>;
  from?: string;
  to?: string;
};

export function useConnectionPositions(
  saved: MatchingConnection[],
  selectedLot: { id: number; key: string } | null,
  selectedResults: ReadonlyMap<number, { key: string }>,
  focus: FocusedItem,
  { lot, result }: Record<Side, WindowBounds>,
) {
  const svg = useRef<SVGSVGElement>(null);
  const { viewport: lotViewport, from: lotFrom, to: lotTo } = lot;
  const { viewport: resultViewport, from: resultFrom, to: resultTo } = result;
  const rows = useRef({
    lot: new Map<number, HTMLTableRowElement>(),
    result: new Map<number, HTMLTableRowElement>(),
  });
  const measure = useRef<() => void>(() => {});
  const frame = useRef<number | null>(null);
  const [layout, setLayout] = useState<ReturnType<typeof connectionLayout>>({
    positions: [],
    boundaries: [],
  });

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
      const viewports = {
        lot: viewportBounds(left),
        result: viewportBounds(right),
      };
      const rects = {
        lot: new Map<number, DOMRect | undefined>(),
        result: new Map<number, DOMRect | undefined>(),
      };
      function rect(side: Side, id: number) {
        const cache = rects[side];
        if (!cache.has(id))
          cache.set(id, rows.current[side].get(id)?.getBoundingClientRect());
        return cache.get(id);
      }

      const connections: MeasuredConnection[] = [];
      function outside(side: Side, id: number, key?: string) {
        if (!key) return;
        const from = side === "lot" ? lotFrom : resultFrom;
        const to = side === "lot" ? lotTo : resultTo;
        const time = Date.parse(key.slice(0, 10));
        if (from && key < from)
          return {
            direction: "ABOVE" as const,
            distance:
              1_000_000 + (Date.parse(from.slice(0, 10)) - time) / 86_400_000,
            kind: "batch" as const,
          };
        if (to && key > to)
          return {
            direction: "BELOW" as const,
            distance:
              1_000_000 + (time - Date.parse(to.slice(0, 10))) / 86_400_000,
            kind: "batch" as const,
          };
        const node = rows.current[side].get(id);
        if (!node?.hidden) return;
        const group = node.closest("tbody")?.querySelector("tr");
        if (!group) return;
        const view = viewports[side];
        const bounds = group.getBoundingClientRect();
        const center = (bounds.top + bounds.bottom) / 2;
        const midpoint = (view.top + view.bottom) / 2;
        return {
          direction:
            center < midpoint ? ("ABOVE" as const) : ("BELOW" as const),
          distance: Math.abs(center - midpoint),
          kind: "collapsed" as const,
        };
      }

      function add(startId: number, endId: number, edge?: MatchingConnection) {
        connections.push({
          lotId: startId,
          resultId: endId,
          lot: rect("lot", startId),
          result: rect("result", endId),
          selected:
            focus.type === "lot" ? startId === focus.id : endId === focus.id,
          draft: edge == null,
          lotOutside: outside(
            "lot",
            startId,
            edge?.shipmentDate &&
              shipmentKey(edge.shipmentDate, edge.shipmentId ?? 0),
          ),
          resultOutside: outside(
            "result",
            endId,
            edge?.auctionDate && resultKey(edge.auctionDate, edge.auctionRound),
          ),
        });
      }
      for (const edge of saved) {
        if (edge.lotId != null && edge.resultId != null)
          add(edge.lotId, edge.resultId, edge);
      }
      const selections: MeasuredSelection[] = [];
      function selected(side: Side, id: number, key: string) {
        selections.push({
          side,
          id,
          row: rect(side, id),
          outside: outside(side, id, key),
        });
      }
      if (selectedLot) selected("lot", selectedLot.id, selectedLot.key);
      for (const [id, { key }] of selectedResults) {
        selected("result", id, key);
        if (selectedLot) add(selectedLot.id, id);
      }

      const next = connectionLayout(
        connections,
        viewports,
        layer.getBoundingClientRect(),
      );
      next.boundaries.push(...selectionBoundaries(selections, viewports));
      setLayout((previous) => {
        const samePositions =
          previous.positions.length === next.positions.length &&
          previous.positions.every((old, index) => {
            const line = next.positions[index];
            return (
              old.key === line.key &&
              old.from === line.from &&
              old.to === line.to &&
              old.right === line.right &&
              old.selected === line.selected
            );
          });
        const sameBoundaries =
          previous.boundaries.length === next.boundaries.length &&
          previous.boundaries.every((old, index) => {
            const edge = next.boundaries[index];
            return (
              old.source === edge.source &&
              old.side === edge.side &&
              old.direction === edge.direction &&
              old.count === edge.count &&
              old.kind === edge.kind &&
              old.targetId === edge.targetId &&
              old.top === edge.top &&
              old.height === edge.height &&
              old.scrollbarWidth === edge.scrollbarWidth
            );
          });
        return samePositions && sameBoundaries ? previous : next;
      });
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
  }, [
    focus,
    lotFrom,
    lotTo,
    lotViewport,
    resultFrom,
    resultTo,
    resultViewport,
    saved,
    schedule,
    selectedLot,
    selectedResults,
  ]);

  return {
    svg,
    register,
    ...layout,
    onScroll: schedule,
  };
}
