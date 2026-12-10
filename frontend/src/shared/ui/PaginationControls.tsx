"use client";

import { useEffect, useState } from "react";
import ReactPaginate from "react-paginate";

type PaginationControlsProps = {
  pageCount: number;
  pageIndex: number;
  pageSize?: number;
  pageSizeOptions?: number[];
  previousLabel?: string;
  nextLabel?: string;
  onPageChange: (pageIndex: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
};

export function PaginationControls({
  pageCount,
  pageIndex,
  pageSize,
  pageSizeOptions,
  previousLabel = "이전",
  nextLabel = "다음",
  onPageChange,
  onPageSizeChange,
}: PaginationControlsProps) {
  const pageRangeDisplayed = useResponsivePageRange();
  const normalizedPageCount = Math.max(0, Math.floor(pageCount));
  const normalizedPageIndex = Math.max(
    0,
    Math.min(pageIndex, normalizedPageCount - 1),
  );

  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-3">
      {normalizedPageCount > 0 ? (
        <ReactPaginate
          breakLabel={"..."}
          containerClassName="flex items-center gap-1"
          disabledClassName="pointer-events-none opacity-40"
          forcePage={normalizedPageIndex}
          nextClassName="h-8"
          nextLabel={nextLabel}
          nextLinkClassName="inline-flex h-8 min-w-8 items-center justify-center rounded border border-input px-2 text-xs font-semibold text-foreground-subtle"
          pageClassName="h-8"
          pageCount={normalizedPageCount}
          pageLinkClassName="inline-flex h-8 min-w-8 items-center justify-center rounded border border-input px-2 text-xs text-foreground-subtle"
          marginPagesDisplayed={1}
          pageRangeDisplayed={pageRangeDisplayed}
          previousClassName="h-8"
          previousLabel={previousLabel}
          previousLinkClassName="inline-flex h-8 min-w-8 items-center justify-center rounded border border-input px-2 text-xs font-semibold text-foreground-subtle"
          activeClassName="[&>a]:border-primary [&>a]:bg-primary [&>a]:font-bold [&>a]:text-white"
          onPageChange={({ selected }) => onPageChange(selected)}
        />
      ) : (
        <span />
      )}

      {pageSize && pageSizeOptions && onPageSizeChange ? (
        <label className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-xs font-semibold text-foreground-subtle">
          <span>페이지당</span>
          <select
            className="bg-white font-bold outline-none"
            value={pageSize}
            onChange={(event) => onPageSizeChange(Number(event.target.value))}
          >
            {pageSizeOptions.map((size) => (
              <option key={size} value={size}>
                {size}개
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </div>
  );
}

function useResponsivePageRange() {
  const [pageRangeDisplayed, setPageRangeDisplayed] = useState(5);

  useEffect(() => {
    const lgRangeQuery = window.matchMedia(
      "(min-width: 64rem) and (max-width: 79.999rem)",
    );

    function syncPageRange() {
      setPageRangeDisplayed(lgRangeQuery.matches ? 2 : 5);
    }

    syncPageRange();
    lgRangeQuery.addEventListener("change", syncPageRange);

    return () => lgRangeQuery.removeEventListener("change", syncPageRange);
  }, []);

  return pageRangeDisplayed;
}
