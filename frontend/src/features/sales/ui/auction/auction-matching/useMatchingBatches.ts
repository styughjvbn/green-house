import { useInfiniteQuery } from "@tanstack/react-query";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type RefObject,
} from "react";
import {
  batchGroups,
  batchKey,
  fetchMatchingBatch,
  type MatchingSide,
  type BatchCursor,
} from "./auctionMatchingQueries";
import { toggleKey } from "./matchingPaneStyles";

const WINDOW_SIZE = 10;

type ScrollTarget = { id: number } | { groupAnchor: string };

type EdgeEvents = Pick<
  HTMLAttributes<HTMLDivElement>,
  "onWheel" | "onKeyDown" | "onTouchStart" | "onTouchEnd"
>;

export type BatchNavigation = {
  pending: boolean;
  error: string;
  edgeEvents: EdgeEvents;
  closed: ReadonlySet<string>;
  toggleGroup: (key: string) => void;
};

function scrollAnchor(pane: HTMLDivElement, retained: Set<string>) {
  const top = pane.getBoundingClientRect().top;
  const visibleTop =
    pane.querySelector("thead")?.getBoundingClientRect().bottom ?? top;
  for (const row of pane.querySelectorAll<HTMLElement>("[data-match-anchor]")) {
    const rect = row.getBoundingClientRect();
    const key = row.dataset.matchAnchor;
    const group = row.closest<HTMLElement>("[data-match-group-key]")?.dataset
      .matchGroupKey;
    if (
      key &&
      group &&
      retained.has(group) &&
      rect.height > 0 &&
      rect.bottom > visibleTop
    )
      return { key, top: rect.top };
  }
  return null;
}

export function useMatchingBatches<Side extends MatchingSide>(
  side: Side,
  marketId: number,
  initialKey: string,
  viewport: RefObject<HTMLDivElement | null>,
  initialTarget?: ScrollTarget,
) {
  const [anchorKey, setAnchorKey] = useState(initialKey);
  const [windowStart, setWindowStart] = useState<string | null>(null);
  const [closed, setClosed] = useState(() => new Set<string>());
  const [jumpVersion, setJumpVersion] = useState(0);
  const reveal = useRef<(ScrollTarget & { focus: boolean }) | null>(
    initialTarget ? { ...initialTarget, focus: false } : null,
  );
  const anchor = useRef<ReturnType<typeof scrollAnchor>>(null);
  const shifting = useRef(false);
  const lastScroll = useRef(0);
  const touchStart = useRef<{ y: number; scrollTop: number } | null>(null);

  const query = useInfiniteQuery({
    queryKey: batchKey(side, marketId, anchorKey),
    initialPageParam: {
      anchor: anchorKey,
      direction: "INITIAL",
    } as BatchCursor,
    queryFn: ({ pageParam, signal }) =>
      fetchMatchingBatch(side, marketId, pageParam, signal),
    getNextPageParam: (last): BatchCursor | undefined => {
      const key = batchGroups(side, last).at(-1);
      return last.hasNext && key
        ? { anchor: key, direction: "AFTER" }
        : undefined;
    },
    getPreviousPageParam: (first): BatchCursor | undefined => {
      const key = batchGroups(side, first)[0];
      return first.hasPrevious && key
        ? { anchor: key, direction: "BEFORE" }
        : undefined;
    },
    staleTime: 60_000,
    gcTime: 15 * 60_000,
  });
  const pages = query.data?.pages;
  const cachedGroupKeys =
    pages?.flatMap((page) => batchGroups(side, page)) ?? [];
  const anchorIndex = cachedGroupKeys.findIndex((key) => key >= anchorKey);
  const split = anchorIndex < 0 ? cachedGroupKeys.length : anchorIndex;
  // Use the same split as the server's initial batch, including at either end of the list.
  const initialStart = Math.max(
    0,
    Math.min(split - WINDOW_SIZE / 2, cachedGroupKeys.length - WINDOW_SIZE),
  );
  const selectedStart =
    windowStart == null
      ? initialStart
      : cachedGroupKeys.findIndex((key) => key >= windowStart);
  const start = Math.min(
    selectedStart < 0 ? initialStart : selectedStart,
    Math.max(0, cachedGroupKeys.length - WINDOW_SIZE),
  );
  const end = start + WINDOW_SIZE;
  const groupKeys = cachedGroupKeys.slice(start, end);
  const firstVisibleKey = groupKeys[0];
  const bufferBefore = start;
  const bufferAfter = Math.max(0, cachedGroupKeys.length - end);
  const {
    fetchPreviousPage,
    fetchNextPage,
    hasPreviousPage,
    hasNextPage,
    isFetching,
    isError,
  } = query;

  useEffect(() => {
    if (!pages || isFetching || isError) return;
    if (hasPreviousPage && bufferBefore < WINDOW_SIZE) {
      void fetchPreviousPage({ cancelRefetch: false });
    } else if (hasNextPage && bufferAfter < WINDOW_SIZE) {
      void fetchNextPage({ cancelRefetch: false });
    }
  }, [
    bufferAfter,
    bufferBefore,
    fetchNextPage,
    fetchPreviousPage,
    hasNextPage,
    hasPreviousPage,
    isError,
    isFetching,
    pages,
  ]);

  useLayoutEffect(() => {
    const pane = viewport.current;
    if (!pane || !pages) return;
    if (reveal.current) {
      const target = reveal.current;
      reveal.current = null;
      let row;
      if ("id" in target) {
        row = pane.querySelector<HTMLElement>(
          `[data-match-anchor="row-${target.id}"]`,
        );
      } else {
        const groups = pane.querySelectorAll<HTMLElement>(
          "[data-match-group-key]",
        );
        const group =
          Array.from(groups).find(
            ({ dataset }) =>
              dataset.matchGroupKey &&
              dataset.matchGroupKey >= target.groupAnchor,
          ) ?? groups[groups.length - 1];
        row = group?.querySelector("tr");
      }
      if (row) {
        const box = pane.getBoundingClientRect();
        const bounds = row.getBoundingClientRect();
        pane.scrollBy({
          top: (bounds.top + bounds.bottom - box.top - box.bottom) / 2,
        });
        if (target.focus) pane.focus({ preventScroll: true });
      }
    } else if (anchor.current) {
      const { key, top } = anchor.current;
      anchor.current = null;
      const row = pane.querySelector<HTMLElement>(
        `[data-match-anchor="${CSS.escape(key)}"]`,
      );
      if (row)
        pane.scrollBy({
          top: row.getBoundingClientRect().top - top,
        });
    }
    shifting.current = false;
    lastScroll.current = pane.scrollTop;
  }, [firstVisibleKey, jumpVersion, pages, viewport]);

  const canMove = (direction: -1 | 1) =>
    direction < 0
      ? bufferBefore > 0 || hasPreviousPage
      : bufferAfter > 0 || hasNextPage;

  function move(direction: -1 | 1) {
    if (shifting.current || !canMove(direction)) return;
    if ((direction < 0 ? bufferBefore : bufferAfter) === 0) {
      if (!isFetching) {
        void (direction < 0 ? fetchPreviousPage : fetchNextPage)({
          cancelRefetch: false,
        });
      }
      return;
    }
    const next = start + direction;
    const pane = viewport.current;
    anchor.current = pane
      ? scrollAnchor(
          pane,
          new Set(cachedGroupKeys.slice(next, next + WINDOW_SIZE)),
        )
      : null;
    shifting.current = true;
    setWindowStart(cachedGroupKeys[next]);
  }

  function onScroll() {
    const pane = viewport.current;
    if (!pane) return;
    const delta = pane.scrollTop - lastScroll.current;
    lastScroll.current = pane.scrollTop;
    if (pane.scrollHeight <= pane.clientHeight) return;
    if (delta < 0 && pane.scrollTop < 24) void move(-1);
    if (
      delta > 0 &&
      pane.scrollHeight - pane.clientHeight - pane.scrollTop < 24
    )
      void move(1);
  }

  // Scroll events stop at the edges, including when the visible groups fit in the pane.
  function moveAtEdge(pane: HTMLDivElement, delta: number) {
    if (delta === 0) return false;
    const direction = delta < 0 ? -1 : 1;
    const atEdge =
      direction < 0
        ? pane.scrollTop <= 0
        : pane.scrollHeight - pane.clientHeight - pane.scrollTop <= 1;
    if (!atEdge || !canMove(direction)) return false;
    move(direction);
    return true;
  }

  function jump(key: string, id: number, group: string) {
    anchor.current = null;
    reveal.current = { id, focus: true };
    setClosed((current) => {
      if (!current.has(group)) return current;
      const next = new Set(current);
      next.delete(group);
      return next;
    });
    if (!groupKeys.includes(key)) {
      const index = cachedGroupKeys.indexOf(key);
      if (index < 0) {
        setWindowStart(null);
        setAnchorKey(key);
      } else {
        const next = Math.max(
          0,
          Math.min(
            index - WINDOW_SIZE / 2,
            cachedGroupKeys.length - WINDOW_SIZE,
          ),
        );
        setWindowStart(cachedGroupKeys[next]);
      }
    }
    setJumpVersion((version) => version + 1);
  }

  const navigation: BatchNavigation = {
    pending: query.isPending,
    error: query.error?.message ?? "",
    edgeEvents: {
      onWheel: (event) => {
        if (!event.ctrlKey) moveAtEdge(event.currentTarget, event.deltaY);
      },
      onKeyDown: (event) => {
        if (event.target !== event.currentTarget) return;
        const up = ["ArrowUp", "PageUp", "Home"].includes(event.key);
        const down = ["ArrowDown", "PageDown", "End"].includes(event.key);
        if ((up || down) && moveAtEdge(event.currentTarget, up ? -1 : 1))
          event.preventDefault();
      },
      onTouchStart: (event) => {
        touchStart.current =
          event.touches.length === 1
            ? {
                y: event.touches[0].clientY,
                scrollTop: event.currentTarget.scrollTop,
              }
            : null;
      },
      onTouchEnd: (event) => {
        const start = touchStart.current;
        touchStart.current = null;
        if (
          !start ||
          start.scrollTop !== event.currentTarget.scrollTop ||
          event.touches.length > 0
        )
          return;
        const delta = start.y - (event.changedTouches[0]?.clientY ?? start.y);
        if (Math.abs(delta) >= 24) moveAtEdge(event.currentTarget, delta);
      },
    },
    closed,
    toggleGroup: (key) => setClosed((current) => toggleKey(current, key)),
  };
  return { navigation, pages, groupKeys, cachedGroupKeys, onScroll, jump };
}
