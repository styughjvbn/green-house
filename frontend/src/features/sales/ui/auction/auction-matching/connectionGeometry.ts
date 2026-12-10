export type Side = "lot" | "result";
type Direction = "ABOVE" | "BELOW";
type OutsideRow = {
  direction: Direction;
  distance: number;
  kind: "batch" | "collapsed";
};
type ConnectionVisibility = "VISIBLE" | Direction | "HIDDEN";
type Bounds = { top: number; bottom: number };

export type ConnectionBoundary = {
  source: "connection" | "selection";
  side: Side;
  direction: Direction;
  count: number;
  kind: "batch" | "collapsed" | "scroll";
  targetId: number;
  top: number;
  height: number;
  scrollbarWidth: number;
};

export type MeasuredSelection = {
  side: Side;
  id: number;
  row: DOMRect | undefined;
  outside?: OutsideRow;
};

export type VisibleConnection = {
  key: string;
  from: number;
  to: number;
  right: number;
  selected: boolean;
  draft: boolean;
  boundary?: Direction;
};

export type MeasuredConnection = {
  lotId: number;
  resultId: number;
  lot: DOMRect | undefined;
  result: DOMRect | undefined;
  lotOutside?: OutsideRow;
  resultOutside?: OutsideRow;
  selected: boolean;
  draft: boolean;
};

type Viewport = Bounds & {
  offset: number;
  boundaryHeight: number;
  scrollbarWidth: number;
};

type BoundaryGroup = {
  side: Side;
  direction: Direction;
  targets: Set<number>;
  targetId: number;
  distance: number;
  visibleAnchor: number;
  kind: ConnectionBoundary["kind"];
};

export function viewportBounds(viewport: HTMLDivElement): Viewport {
  const rect = viewport.getBoundingClientRect();
  const top = Math.max(
    rect.top,
    viewport.querySelector("thead")?.getBoundingClientRect().bottom ?? rect.top,
  );
  const bottom = rect.top + viewport.clientHeight;
  return {
    top,
    bottom,
    offset: rect.top - viewport.offsetTop,
    boundaryHeight: Math.min(28, Math.max(0, (bottom - top) / 3)),
    scrollbarWidth: viewport.offsetWidth - viewport.clientWidth,
  };
}

function getVisibility(
  row: DOMRect | undefined,
  clip: Bounds,
): ConnectionVisibility {
  if (!row?.height || clip.bottom <= clip.top) return "HIDDEN";
  if (row.bottom <= clip.top) return "ABOVE";
  if (row.top >= clip.bottom) return "BELOW";
  return "VISIBLE";
}

function rowAnchor(row: DOMRect, clip: Bounds) {
  return (Math.max(row.top, clip.top) + Math.min(row.bottom, clip.bottom)) / 2;
}

function boundaryPlacement(area: Viewport, direction: Direction) {
  const height = area.boundaryHeight;
  return {
    top:
      (direction === "ABOVE" ? area.top : area.bottom - height) - area.offset,
    height,
    scrollbarWidth: area.scrollbarWidth,
  };
}

export function selectionBoundaries(
  selections: MeasuredSelection[],
  viewports: Record<Side, Viewport>,
): ConnectionBoundary[] {
  const groups = new Map<
    string,
    { boundary: ConnectionBoundary; distance: number }
  >();
  for (const { side, id, row, outside } of selections) {
    const area = viewports[side];
    if (area.boundaryHeight === 0) continue;
    const direction = outside?.direction ?? getVisibility(row, area);
    if (direction !== "ABOVE" && direction !== "BELOW") continue;
    const distance =
      outside?.distance ??
      (direction === "ABOVE" ? area.top - row!.bottom : row!.top - area.bottom);
    const key = `${side}-${direction}`;
    const group = groups.get(key);
    if (group && distance >= group.distance) {
      group.boundary.count++;
    } else {
      groups.set(key, {
        distance,
        boundary: {
          source: "selection",
          side,
          direction,
          count: (group?.boundary.count ?? 0) + 1,
          kind: outside?.kind ?? "scroll",
          targetId: id,
          ...boundaryPlacement(area, direction),
        },
      });
    }
  }
  return Array.from(groups.values(), ({ boundary }) => boundary);
}

export function connectionLayout(
  connections: MeasuredConnection[],
  viewports: Record<Side, Viewport>,
  origin: DOMRect,
) {
  const clips = { lot: { ...viewports.lot }, result: { ...viewports.result } };
  const base = measure(clips);
  if (!base.boundaries.length) return base;

  // Find the occupied edges from the unobscured viewport to keep overlays stable at row boundaries.
  for (const { side, direction, height } of base.boundaries) {
    if (direction === "ABOVE") clips[side].top += height;
    else clips[side].bottom -= height;
  }
  return measure(clips);

  function measure(clips: Record<Side, Bounds>) {
    const positions: VisibleConnection[] = [];
    const groups = new Map<string, BoundaryGroup>();
    const right = Math.max(4, origin.width - 4);

    for (const edge of connections) {
      const lot =
        edge.lotOutside?.direction ?? getVisibility(edge.lot, clips.lot);
      const result =
        edge.resultOutside?.direction ??
        getVisibility(edge.result, clips.result);
      if (lot === "HIDDEN" || result === "HIDDEN") continue;
      if (
        lot === "VISIBLE" &&
        result === "VISIBLE" &&
        edge.lot &&
        edge.result
      ) {
        positions.push({
          key: `${edge.lotId}-${edge.resultId}-${edge.draft}`,
          from: rowAnchor(edge.lot, clips.lot) - origin.top,
          to: rowAnchor(edge.result, clips.result) - origin.top,
          right,
          selected: edge.selected,
          draft: edge.draft,
        });
        continue;
      }
      if (
        !edge.selected ||
        edge.draft ||
        (lot !== "VISIBLE" && result !== "VISIBLE")
      )
        continue;

      const side = lot === "VISIBLE" ? "result" : "lot";
      const direction = side === "lot" ? lot : result;
      if (direction === "VISIBLE") continue;
      const target = side === "lot" ? edge.lot : edge.result;
      const outside = side === "lot" ? edge.lotOutside : edge.resultOutside;
      const targetId = side === "lot" ? edge.lotId : edge.resultId;
      const distance =
        outside?.distance ??
        (target == null
          ? Number.POSITIVE_INFINITY
          : direction === "ABOVE"
            ? clips[side].top - target.bottom
            : target.top - clips[side].bottom);
      const key = `${side}-${direction}`;
      const group = groups.get(key);
      group?.targets.add(targetId);
      if (!group || distance < group.distance) {
        const visibleAnchor =
          side === "lot"
            ? rowAnchor(edge.result!, clips.result)
            : rowAnchor(edge.lot!, clips.lot);
        groups.set(key, {
          side,
          direction,
          targets: group?.targets ?? new Set([targetId]),
          targetId,
          distance,
          visibleAnchor,
          kind: outside?.kind ?? "scroll",
        });
      }
    }

    const boundaries: ConnectionBoundary[] = [];
    for (const [key, group] of groups) {
      const { side, direction, targets, targetId, visibleAnchor } = group;
      const area = viewports[side];
      const placement = boundaryPlacement(area, direction);
      const boundaryAnchor = placement.top + area.offset + placement.height / 2;
      boundaries.push({
        source: "connection",
        side,
        direction,
        count: targets.size,
        kind: group.kind,
        targetId,
        ...placement,
      });
      positions.push({
        key,
        from: (side === "lot" ? boundaryAnchor : visibleAnchor) - origin.top,
        to: (side === "result" ? boundaryAnchor : visibleAnchor) - origin.top,
        right,
        selected: true,
        draft: false,
        boundary: direction,
      });
    }
    return { positions, boundaries };
  }
}
