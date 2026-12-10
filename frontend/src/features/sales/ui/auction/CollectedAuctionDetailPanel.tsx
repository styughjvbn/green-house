"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { useMemo, useRef, useState } from "react";
import { DataTable } from "@/shared/ui/DataTable";
import { FilterSelect } from "@/shared/ui/FilterControls";
import { ListFilterToolbar } from "@/shared/ui/ListFilterToolbar";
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

function resultColumns(selectedRowId: string | undefined): ColumnDef<Result>[] {
  return [
    {
      accessorKey: "auctionNumber",
      header: "경매번호",
      size: 80,
      meta: { hideable: false },
      cell: ({ row: { original: row } }) => (
        <button
          type="button"
          aria-label={`${label(row.auctionNumber)} · ${row.pageNumber}쪽 ${row.rowNumber}행 상세 보기`}
          aria-pressed={rowKey(row) === selectedRowId}
          className="rounded-sm text-left font-semibold underline-offset-4 hover:underline focus-visible:-outline-offset-2 focus-visible:outline-ring"
        >
          {label(row.auctionNumber)}
        </button>
      ),
    },
    {
      accessorKey: "itemName",
      header: "품목",
      size: 100,
      cell: ({ row }) => {
        const itemName = label(row.original.itemName);
        return <span title={itemName}>{itemName}</span>;
      },
    },
    {
      accessorKey: "grade",
      header: "등급",
      size: 56,
      cell: ({ row }) => {
        const grade = gradeLabel(row.original);
        return <span title={grade}>{grade}</span>;
      },
    },
    {
      accessorKey: "quantity",
      header: "수량",
      size: 56,
      meta: { align: "right", cellClassName: "tabular-nums" },
      cell: ({ row }) => numberLabel(row.original.quantity, "분"),
    },
    {
      accessorKey: "unitPrice",
      header: "단가",
      size: 76,
      meta: { align: "right", cellClassName: "tabular-nums" },
      cell: ({ row }) => numberLabel(row.original.unitPrice),
    },
    {
      accessorKey: "saleAmount",
      header: "금액",
      size: 96,
      meta: { align: "right", cellClassName: "tabular-nums" },
      cell: ({ row }) => numberLabel(row.original.saleAmount),
    },
    {
      accessorKey: "memo",
      header: "메모",
      size: 106,
      cell: ({ row }) => {
        const memo = memoLabel(row.original);
        return <span title={memo}>{memo}</span>;
      },
    },
    {
      accessorKey: "status",
      header: "연결 상태",
      size: 88,
      cell: ({ row }) => {
        const status = row.original.status;
        return status ? (
          <span className={`font-semibold ${statusStyles[status]}`}>
            {statusLabels[status]}
          </span>
        ) : (
          <span className="text-muted-foreground">–</span>
        );
      },
    },
  ];
}

export function CollectedAuctionDetailPanel({
  group,
  rows,
  selected,
  loading,
  error,
  status,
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
  const [filterDraft, setFilterDraft] = useState({ status, value: status });
  if (filterDraft.status !== status) setFilterDraft({ status, value: status });
  // 직접 입력은 이번 버전에서 의도적으로 막아 두었다(AuctionMatchingDialog manualAction TODO).
  // 진입 버튼을 복구할 때 그대로 쓰도록 제출 경로는 유지한다.
  const resultEntry = useAuctionResultEntry();
  const selectedRowId = selected && rowKey(selected);
  const columns = useMemo(() => resultColumns(selectedRowId), [selectedRowId]);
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
      className="flex min-h-0 min-w-0 flex-col rounded-md border border-border bg-card text-card-foreground lg:overflow-hidden"
      aria-label="경매 결과 상세"
    >
      {group ? (
        <div className="min-h-0 space-y-3 overflow-y-auto p-3">
          <div className="flex justify-end">
            <CollectedAuctionSourceDialog
              documents={documents}
              selected={selected}
            />
          </div>
          <div
            ref={resultsViewport}
            className="flex max-h-[clamp(16rem,52vh,34rem)] flex-col focus-visible:outline-2 focus-visible:outline-ring"
            role="region"
            aria-label="수집된 결과 행"
            tabIndex={0}
          >
            <DataTable
              title={
                <span className="block truncate">
                  {group.auctionDate ?? "날짜 미확인"} ·{" "}
                  {group.market ?? "경매장 미확인"}
                </span>
              }
              totalLabel={`경매 결과 ${(group.resultCount ?? 0).toLocaleString("ko-KR")}건`}
              columns={columns}
              data={rows}
              emptyMessage="조건에 맞는 세부 행이 없습니다."
              errorMessage={error}
              getRowId={rowKey}
              isLoading={loading}
              onRowClick={onSelect}
              selectedRowId={selectedRowId}
              settingsKey="sales.faxAuctionResultRows"
              headerToolbar={(columnSettings, heading) => (
                <ListFilterToolbar
                  activeCount={status ? 1 : 0}
                  appliedBadges={
                    status
                      ? [
                          {
                            key: "status",
                            label: statusLabels[status],
                            onRemove: () => onStatusChange(""),
                          },
                        ]
                      : []
                  }
                  loading={loading}
                  leadingControls={heading}
                  settingsControl={columnSettings}
                  showSearch={false}
                  onReset={() => onStatusChange("")}
                  onResetFilters={() => setFilterDraft({ status, value: "" })}
                  onSearch={() => onStatusChange(filterDraft.value)}
                >
                  <FilterSelect
                    label="연결 상태"
                    layout="row"
                    value={filterDraft.value}
                    onChange={(selectedValue) => {
                      const option = filters.find(
                        ({ value }) => value === selectedValue,
                      );
                      if (option)
                        setFilterDraft({ status, value: option.value });
                    }}
                  >
                    {filters.map(({ value, count }) => (
                      <option key={value} value={value}>
                        {value ? statusLabels[value] : "전체"}{" "}
                        {(count ?? 0).toLocaleString("ko-KR")}
                      </option>
                    ))}
                  </FilterSelect>
                </ListFilterToolbar>
              )}
            />
            {(page > 0 || hasNext) && (
              <div
                className="flex shrink-0 items-center justify-end gap-2 px-2 py-1.5 text-xs"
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
      ) : (
        <p className="p-3 text-sm text-muted-foreground" role="status">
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
