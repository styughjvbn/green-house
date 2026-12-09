"use client";

import { useRef, useState } from "react";
import { Button } from "@/shared/ui/primitives/button";
import { useAuctionResultEntry } from "../../model/useAuctionResultEntry";
import { AuctionMatchingDialog } from "./auction-matching/AuctionMatchingDialog";
import { CollectedAuctionReview } from "./CollectedAuctionReview";
import { CollectedAuctionSourceDialog } from "./CollectedAuctionSourceDialog";
import {
  gradeLabel,
  label,
  memoLabel,
  numberLabel,
  rowKey,
  statusLabels,
  statusStyles,
  type Group,
  type Result,
  type ResultFilter,
} from "./collectedAuctionDisplay";

const columns = [
  { key: "auctionNumber", title: "경매번호" },
  { key: "itemName", title: "품목" },
  { key: "grade", title: "등급" },
  { key: "quantity", title: "수량" },
  { key: "unitPrice", title: "단가" },
  { key: "memo", title: "메모" },
  { key: "status", title: "연결 상태" },
];
const cell = "px-2 py-2 align-middle";

export function CollectedAuctionDetailPanel({
  group,
  rows,
  selected,
  loading,
  error,
  status,
  showDocumentCount,
  page,
  hasNext,
  onSelect,
  onStatusChange,
  onPageChange,
}: {
  group?: Group;
  rows: Result[];
  selected?: Result;
  loading: boolean;
  error?: string;
  status: ResultFilter;
  showDocumentCount: boolean;
  page: number;
  hasNext?: boolean;
  onSelect: (row: Result) => void;
  onStatusChange: (value: ResultFilter) => void;
  onPageChange: (value: number) => void;
}) {
  const resultsViewport = useRef<HTMLDivElement>(null);
  const matchingTrigger = useRef<HTMLButtonElement>(null);
  const [matching, setMatching] = useState<{
    resultId: number;
    preferredLotId?: number;
  } | null>(null);
  const resultEntry = useAuctionResultEntry();
  const filters: { value: ResultFilter; count?: number }[] = group
    ? [
        { value: "", count: group.resultCount },
        { value: "MATCH_PENDING", count: group.pendingCount },
        { value: "REVIEW_REQUIRED", count: group.reviewCount },
        { value: "CONFIRMED", count: group.confirmedCount },
      ]
    : [];
  const documents = new Map<string, Result[]>();
  for (const row of rows) {
    const key = row.documentId ?? row.originalPath;
    if (!key) continue;
    const document = documents.get(key);
    if (document) document.push(row);
    else documents.set(key, [row]);
  }

  return (
    <section
      className="border-border bg-card text-card-foreground flex min-h-0 min-w-0 flex-col rounded-md border lg:overflow-hidden"
      aria-label="경매 결과 상세"
    >
      {group ? (
        <>
          <header className="flex shrink-0 flex-wrap items-start justify-between gap-2 px-3 pt-3 pb-2.5">
            <div>
              <h2 className="font-semibold">
                {group.auctionDate ?? "날짜 미확인"} ·{" "}
                {group.market ?? "경매장 미확인"}
              </h2>
              <p className="text-muted-foreground mt-0.5 text-xs">
                {showDocumentCount &&
                  documents.size > 0 &&
                  `팩스 결과지 ${documents.size.toLocaleString("ko-KR")}건 · `}
                경매 결과 {(group.resultCount ?? 0).toLocaleString("ko-KR")}건
              </p>
            </div>
            <CollectedAuctionSourceDialog
              documents={documents}
              selected={selected}
            />
            <div
              className="flex w-full flex-wrap gap-1.5"
              role="group"
              aria-label="연결 상태 필터"
            >
              {filters.map(({ value, count }) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={status === value ? "secondary" : "outline"}
                  className={status === value ? "border-primary/30 border" : ""}
                  aria-pressed={status === value}
                  onClick={() => onStatusChange(value)}
                >
                  {value ? statusLabels[value] : "전체"}{" "}
                  {(count ?? 0).toLocaleString("ko-KR")}
                </Button>
              ))}
            </div>
          </header>

          <div className="min-h-0 space-y-3 overflow-y-auto px-3 pb-3">
            <div className="border-border overflow-hidden rounded-md border">
              <div
                ref={resultsViewport}
                className="focus-visible:outline-ring max-h-[clamp(10rem,34vh,24rem)] overflow-auto focus-visible:outline-2 focus-visible:-outline-offset-2"
                role="region"
                aria-label="수집된 결과 행"
                tabIndex={0}
              >
                <table className="w-full min-w-[30rem] table-fixed text-left text-xs">
                  <colgroup>
                    <col className="w-[13%]" />
                    <col className="w-[18%]" />
                    <col className="w-[9%]" />
                    <col className="w-[11%]" />
                    <col className="w-[13%]" />
                    <col className="w-[21%]" />
                    <col className="w-[15%]" />
                  </colgroup>
                  <thead className="bg-muted text-muted-foreground sticky top-0 z-10">
                    <tr>
                      {columns.map(({ key, title }) => (
                        <th
                          key={key}
                          scope="col"
                          className={`${cell} font-semibold whitespace-nowrap ${key === "quantity" || key === "unitPrice" ? "text-right" : ""}`}
                        >
                          {title}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-border divide-y">
                    {rows.map((row) => (
                      <ResultTableRow
                        key={rowKey(row)}
                        row={row}
                        active={row === selected}
                        onSelect={() => onSelect(row)}
                      />
                    ))}
                    {rows.length === 0 && (
                      <tr>
                        <td
                          colSpan={columns.length}
                          className="text-muted-foreground p-4 text-center"
                        >
                          <span role={error ? "alert" : "status"}>
                            {error ??
                              (loading
                                ? "불러오는 중입니다."
                                : "조건에 맞는 세부 행이 없습니다.")}
                          </span>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {(page > 0 || hasNext) && (
                <div
                  className="border-border flex items-center justify-end gap-2 border-t px-2 py-1.5 text-xs"
                  aria-label="페이지 이동"
                >
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page === 0 || loading}
                    onClick={() => onPageChange(page - 1)}
                  >
                    이전
                  </Button>
                  <span>{page + 1}쪽</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!hasNext || loading}
                    onClick={() => onPageChange(page + 1)}
                  >
                    다음
                  </Button>
                </div>
              )}
            </div>
            {selected && (
              <CollectedAuctionReview
                key={rowKey(selected)}
                row={selected}
                onOpenMatching={(trigger, preferredLotId) => {
                  if (selected.resultId == null) return;
                  matchingTrigger.current = trigger;
                  setMatching({ resultId: selected.resultId, preferredLotId });
                }}
              />
            )}
          </div>
        </>
      ) : (
        <p className="text-muted-foreground p-3 text-sm" role="status">
          경매일과 경매장을 선택하면 세부 결과를 볼 수 있습니다.
        </p>
      )}
      {matching !== null && (
        <AuctionMatchingDialog
          entry={{ type: "result", id: matching.resultId }}
          preferredLotId={matching.preferredLotId}
          onClose={() => setMatching(null)}
          onRestoreFocus={() => {
            if (matchingTrigger.current?.isConnected)
              matchingTrigger.current.focus();
            else resultsViewport.current?.focus();
          }}
          onManualResult={resultEntry.submit}
          loading={resultEntry.pending}
        />
      )}
    </section>
  );
}

function ResultTableRow({
  row,
  active,
  onSelect,
}: {
  row: Result;
  active: boolean;
  onSelect: () => void;
}) {
  const memo = memoLabel(row);
  return (
    <tr
      className={
        active ? "bg-accent cursor-pointer" : "hover:bg-muted/70 cursor-pointer"
      }
      onClick={onSelect}
    >
      <th scope="row" className={cell}>
        <button
          type="button"
          aria-label={`${label(row.auctionNumber)} · ${row.pageNumber}쪽 ${row.rowNumber}행 상세 보기`}
          aria-pressed={active}
          className="focus-visible:outline-ring rounded-sm text-left font-semibold underline-offset-4 hover:underline focus-visible:outline-2"
          onClick={(event) => {
            event.stopPropagation();
            onSelect();
          }}
        >
          {label(row.auctionNumber)}
        </button>
      </th>
      <td className={`${cell} truncate`} title={label(row.itemName)}>
        {label(row.itemName)}
      </td>
      <td className={`${cell} truncate`} title={gradeLabel(row)}>
        {gradeLabel(row)}
      </td>
      <td className={`${cell} text-right whitespace-nowrap tabular-nums`}>
        {numberLabel(row.quantity, "분")}
      </td>
      <td className={`${cell} text-right whitespace-nowrap tabular-nums`}>
        {numberLabel(row.unitPrice, "원")}
      </td>
      <td className={`${cell} truncate`} title={memo}>
        {memo}
      </td>
      <td
        className={`${cell} font-semibold whitespace-nowrap ${row.status ? statusStyles[row.status] : "text-muted-foreground"}`}
      >
        {row.status ? statusLabels[row.status] : "–"}
      </td>
    </tr>
  );
}
