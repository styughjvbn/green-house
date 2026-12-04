"use client";

import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useSearchParams } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { requestApi } from "@/shared/api/client";
import type { components } from "@/shared/api/generated/openapi";
import { useUrlPagedListState } from "@/shared/api/useUrlPagedListState";
import { useUrlSearchParamsWriter } from "@/shared/lib/useUrlSearchParamsWriter";
import { DataTable } from "@/shared/ui/DataTable";
import {
  FilterCheck,
  FilterDateRange,
  FilterSelect,
} from "@/shared/ui/FilterControls";
import { ListFilterToolbar } from "@/shared/ui/ListFilterToolbar";
import {
  periodFilterBadge,
  valueFilterBadge,
} from "@/shared/ui/listFilterBadges";
import { CollectedAuctionReview } from "./auction/CollectedAuctionReview";
import { CollectedAuctionAutoMatch } from "./auction/CollectedAuctionAutoMatch";
import { TabLayout, TabSplit } from "@/shared/ui/TabLayout";

type Group = components["schemas"]["FaxAuctionResultGroup"];
type Result = components["schemas"]["FaxAuctionResultRow"];
type Status = NonNullable<Result["status"]>;

const emptyGroupFilters = () => ({
  auctionNumber: "",
  from: "",
  to: "",
  market: "",
  reviewOnly: false,
});
type GroupFilters = ReturnType<typeof emptyGroupFilters>;
const groupFilterKeys = Object.keys(emptyGroupFilters());
const groupDetailParams = ["group", "row", "rowPage", "status"];
const groupPageSizes = [10, 20, 50];
const defaultGroupPageSize = 20;

function writeGroupFilters(params: URLSearchParams, filters: GroupFilters) {
  for (const [key, value] of Object.entries(filters)) {
    const filter = typeof value === "string" ? value.trim() : value;
    if (filter) params.set(key, String(filter));
    else params.delete(key);
  }
}

const statusLabels: Record<Status, string> = {
  MATCH_PENDING: "매칭 대기",
  REVIEW_REQUIRED: "검토 필요",
  CONFIRMED: "연결 완료",
  CORRECTION_REQUIRED: "정정 검토",
};
const statusStyles: Record<Status, string> = {
  MATCH_PENDING: "bg-sky-100 text-sky-900",
  REVIEW_REQUIRED: "bg-amber-100 text-amber-900",
  CONFIRMED: "bg-green-100 text-green-900",
  CORRECTION_REQUIRED: "bg-amber-100 text-amber-900",
};
const reviewLabels: Record<string, string> = {
  sequenceNumber: "원본 순번",
  auctionNumber: "경매번호",
  itemName: "품종",
  grade: "등급",
  memo: "메모",
  quantity: "수량",
  unitPrice: "단가",
  saleAmount: "판매금액",
  numeric_value_missing_or_invalid: "수량·금액 판독 확인",
  row_amount_mismatch: "수량 × 단가와 판매금액 불일치",
  duplicate_auction_number: "같은 경매번호가 여러 원본에서 발견됨",
};

const panel =
  "flex min-h-0 min-w-0 flex-col rounded-md border border-[#dbe3d9] bg-white lg:overflow-hidden";
const input =
  "min-w-0 rounded-md border border-[#dbe3d9] px-2.5 py-1.5 text-sm";
const button = `${input} bg-white font-medium hover:bg-green-50 disabled:opacity-40`;
const selectionLabel = "font-semibold underline-offset-4 hover:underline";

const groupColumns: ColumnDef<Group>[] = [
  {
    accessorKey: "auctionDate",
    header: "경매일",
    size: 104,
    cell: ({ row }) => (
      <button
        type="button"
        className={selectionLabel}
        aria-label={`${row.original.auctionDate ?? "날짜 미확인"} ${row.original.market ?? "경매장 미확인"} 결과 보기`}
      >
        {row.original.auctionDate ?? "미확인"}
      </button>
    ),
  },
  {
    accessorKey: "market",
    header: "경매장",
    size: 88,
    cell: ({ row }) => row.original.market ?? "미확인",
  },
  {
    accessorKey: "resultCount",
    header: "결과",
    size: 50,
    meta: { align: "right" },
  },
  {
    accessorKey: "pendingCount",
    header: "대기",
    size: 50,
    meta: { align: "right" },
  },
  {
    accessorKey: "reviewCount",
    header: "검토",
    size: 50,
    meta: { align: "right" },
  },
];

const resultColumns: ColumnDef<Result>[] = [
  {
    accessorKey: "auctionNumber",
    header: "경매번호",
    size: 95,
    cell: ({ row }) => {
      const result = row.original;
      return (
        <button
          type="button"
          className={selectionLabel}
          aria-label={`${label(result.auctionNumber)} · ${result.pageNumber}쪽 ${result.rowNumber}행 상세 보기`}
        >
          {label(result.auctionNumber)}
        </button>
      );
    },
  },
  {
    accessorKey: "itemName",
    header: "품종 / 등급",
    size: 144,
    cell: ({ row }) =>
      [label(row.original.itemName), row.original.grade]
        .filter(Boolean)
        .join(" / "),
  },
  {
    accessorKey: "quantity",
    header: "수량",
    size: 80,
    cell: ({ row }) => numberLabel(row.original.quantity, "분"),
    meta: { align: "right" },
  },
  {
    accessorKey: "unitPrice",
    header: "단가",
    size: 90,
    cell: ({ row }) => numberLabel(row.original.unitPrice, "원"),
    meta: { align: "right" },
  },
  {
    accessorKey: "saleAmount",
    header: "판매금액",
    size: 100,
    cell: ({ row }) => numberLabel(row.original.saleAmount, "원"),
    meta: { align: "right" },
  },
  {
    accessorKey: "memo",
    header: "메모",
    size: 135,
    cell: ({ row }) => {
      const value = memoLabel(row.original);
      return <span title={value}>{value}</span>;
    },
  },
  {
    accessorKey: "status",
    header: "연결 상태",
    size: 100,
    cell: ({ row }) => {
      const status = row.original.status;
      return status ? (
        <span
          className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${statusStyles[status]}`}
        >
          {statusLabels[status]}
        </span>
      ) : null;
    },
  },
];

function pageNumber(value: string | null) {
  const page = Number(value);
  return Number.isInteger(page) && page >= 0 && page <= 2_147_483_647
    ? page
    : 0;
}

function groupKey(group: Group) {
  return JSON.stringify([group.auctionDate ?? "", group.market ?? ""]);
}

function rowKey(row: Result) {
  return `${row.documentId}/${row.pageNumber}/${row.rowNumber}`;
}

function label(value: string | null | undefined) {
  return value || "판독 불가";
}

function numberLabel(value: number | null | undefined, unit: string) {
  return value == null
    ? "판독 불가"
    : `${value.toLocaleString("ko-KR")}${unit}`;
}

function memoLabel(row: Result) {
  return (
    row.memo ?? (row.reviewFields?.includes("memo") ? "판독 불가" : "빈칸")
  );
}

function groupQueryString(values: Record<string, string | number>) {
  return new URLSearchParams(
    Object.entries(values)
      .filter(([, value]) => value !== "")
      .map(([key, value]) => [key, String(value)]),
  ).toString();
}

export function SalesAuctionResultsPage() {
  const params = useSearchParams();
  const write = useUrlSearchParamsWriter();
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const market = params.get("market") ?? "";
  const auctionNumber = params.get("auctionNumber") ?? "";
  const reviewOnly = params.get("reviewOnly") === "true";
  const groupList = useUrlPagedListState({
    emptyFilters: emptyGroupFilters,
    filterKeys: groupFilterKeys,
    resetParamKeys: groupDetailParams,
    routeFilters: { auctionNumber, from, to, market, reviewOnly },
    writeFilterParams: writeGroupFilters,
  });
  const filterBadges = [
    ...valueFilterBadge(
      "auctionNumber",
      `검색: ${auctionNumber}`,
      auctionNumber,
      groupList.removeFilters,
    ),
    ...periodFilterBadge(from, to, ["from", "to"], groupList.removeFilters),
    ...valueFilterBadge(
      "market",
      `경매장: ${market}`,
      market,
      groupList.removeFilters,
    ),
    ...valueFilterBadge(
      "reviewOnly",
      "검토 필요만",
      reviewOnly,
      groupList.removeFilters,
    ),
  ];
  const page = pageNumber(params.get("page"));
  const requestedSize = Number(params.get("size"));
  const size = groupPageSizes.includes(requestedSize)
    ? requestedSize
    : defaultGroupPageSize;
  const rowPage = pageNumber(params.get("rowPage"));
  const statusParam = params.get("status");
  const status =
    statusParam === "MATCH_PENDING" ||
    statusParam === "REVIEW_REQUIRED" ||
    statusParam === "CONFIRMED"
      ? statusParam
      : "";

  const groupQuery = groupQueryString({
    from,
    to,
    market,
    auctionNumber,
    page,
    size,
    reviewOnly: reviewOnly ? "true" : "",
  });
  const groups = useQuery({
    queryKey: ["sales", "fax-auction-result-groups", groupQuery],
    queryFn: ({ signal }) =>
      requestApi<components["schemas"]["FaxAuctionResultGroupPage"]>(
        `/auction-results/groups?${groupQuery}`,
        { signal },
      ),
    refetchInterval: 30_000,
  });

  const totalElements = groups.data?.totalElements ?? 0;
  const totalPages = groups.data?.sourceConfigured
    ? Math.ceil(totalElements / size)
    : undefined;
  useEffect(() => {
    if (totalPages === undefined) return;
    const lastPage = Math.max(0, totalPages - 1);
    if (page <= lastPage) return;
    write((url) => {
      url.set("page", String(lastPage));
      groupDetailParams.forEach((key) => url.delete(key));
    });
  }, [page, totalPages, write]);

  const items = groups.data?.items ?? [];
  const selected =
    items.find((item) => groupKey(item) === params.get("group")) ?? items[0];
  const selectedGroupKey = selected ? groupKey(selected) : undefined;
  const detailQuery = groupQueryString({
    auctionDate: selected?.auctionDate ?? "",
    market: selected?.market ?? "",
    auctionNumber,
    status,
    page: rowPage,
  });
  const rows = useQuery({
    queryKey: [
      "sales",
      "fax-auction-result-rows",
      selectedGroupKey,
      detailQuery,
    ],
    queryFn: ({ signal }) =>
      requestApi<components["schemas"]["FaxResultPageFaxAuctionResultRow"]>(
        `/auction-results/rows?${detailQuery}`,
        { signal },
      ),
    enabled: selected !== undefined,
    refetchInterval: 30_000,
  });

  const rowSelection = params.get("row");
  const selectedRow = rowSelection
    ? rows.data?.items?.find(
        (item) =>
          rowKey(item) === rowSelection ||
          String(item.resultId) === rowSelection,
      )
    : auctionNumber
      ? rows.data?.items?.[0]
      : undefined;

  function selectGroup(group: Group) {
    write((next) => {
      next.set("group", groupKey(group));
      for (const name of ["row", "rowPage", "status"]) next.delete(name);
    }, "push");
  }

  function selectStatus(value: Status | "") {
    write((next) => {
      if (value) next.set("status", value);
      else next.delete("status");
      next.delete("rowPage");
      next.delete("row");
    }, "push");
  }

  return (
    <main className="h-full min-h-0">
      <TabLayout>
        <TabSplit columns="lg:grid-cols-[minmax(320px,0.8fr)_minmax(0,1.2fr)]">
          <section
            className="flex min-h-0 min-w-0 flex-col"
            aria-label="경매 결과 목록"
          >
            <DataTable
              title="경매 결과 목록"
              actions={
                <CollectedAuctionAutoMatch
                  enabled={groups.data?.sourceConfigured === true}
                />
              }
              totalLabel={
                groups.data?.sourceConfigured
                  ? `총 ${totalElements.toLocaleString("ko-KR")}건`
                  : undefined
              }
              settingsKey="sales.faxAuctionResultGroups"
              columns={groupColumns}
              getRowId={groupKey}
              data={items}
              pageIndex={page}
              pageSize={size}
              pageSizeOptions={groupPageSizes}
              totalPages={totalPages}
              onPageChange={(value) => {
                write((url) => {
                  url.set("page", String(value));
                  groupDetailParams.forEach((key) => url.delete(key));
                }, "push");
              }}
              onPageSizeChange={groupList.changePageSize}
              isLoading={groups.isPending}
              errorMessage={groups.error?.message}
              emptyMessage={
                groups.data?.sourceConfigured === false
                  ? "팩스 수집 연동이 설정되지 않았습니다."
                  : "수집된 경매 결과가 없습니다."
              }
              filteredEmptyMessage="조건에 맞는 경매 결과가 없습니다."
              hasAppliedFilters={
                groups.data?.sourceConfigured === true &&
                Boolean(from || to || market || auctionNumber || reviewOnly)
              }
              selectedRowId={selectedGroupKey}
              onRowClick={selectGroup}
              toolbar={(columnSettings) => (
                <ListFilterToolbar
                  activeCount={
                    filterBadges.filter(
                      (badge) => badge.key !== "auctionNumber",
                    ).length
                  }
                  appliedBadges={filterBadges}
                  appliedKeyword={auctionNumber}
                  keyword={groupList.filters.auctionNumber}
                  loading={groups.isPending}
                  searchLabel="경매번호"
                  searchPlaceholder="경매번호 검색"
                  settingsControl={columnSettings}
                  onKeywordChange={(value) =>
                    groupList.updateFilter("auctionNumber", value)
                  }
                  onClearKeyword={() =>
                    groupList.removeFilters(["auctionNumber"])
                  }
                  onReset={groupList.reset}
                  onResetFilters={() =>
                    groupList.replaceFilters({
                      ...emptyGroupFilters(),
                      auctionNumber: groupList.filters.auctionNumber,
                    })
                  }
                  onSearch={groupList.search}
                  checkboxFilters={
                    <FilterCheck
                      label="검토 필요만"
                      checked={groupList.filters.reviewOnly}
                      onChange={(checked) =>
                        groupList.updateFilter("reviewOnly", checked)
                      }
                    />
                  }
                >
                  <FilterDateRange
                    layout="row"
                    from={groupList.filters.from}
                    to={groupList.filters.to}
                    onFromChange={(value) =>
                      groupList.updateFilter("from", value)
                    }
                    onToChange={(value) => groupList.updateFilter("to", value)}
                  />
                  <FilterSelect
                    layout="row"
                    label="경매장"
                    value={groupList.filters.market}
                    onChange={(value) =>
                      groupList.updateFilter("market", value)
                    }
                  >
                    <option value="">전체</option>
                    <option value="음성">음성</option>
                    <option value="유통(양재)">유통(양재)</option>
                  </FilterSelect>
                </ListFilterToolbar>
              )}
            />
          </section>

          <section className={panel} aria-label="경매 결과 상세">
            {selected ? (
              <>
                <header className="space-y-2 border-b border-[#dbe3d9] p-3">
                  <h2 className="font-semibold">
                    {selected.auctionDate ?? "날짜 미확인"} ·{" "}
                    {selected.market ?? "경매장 미확인"}
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        "",
                        "MATCH_PENDING",
                        "REVIEW_REQUIRED",
                        "CONFIRMED",
                      ] as const
                    ).map((value) => (
                      <button
                        key={value}
                        type="button"
                        className={
                          status === value
                            ? `${button} border-green-600 bg-green-50 text-green-900`
                            : button
                        }
                        aria-pressed={status === value}
                        onClick={() => selectStatus(value)}
                      >
                        {value ? statusLabels[value] : "전체"}{" "}
                        {value === "MATCH_PENDING"
                          ? selected.pendingCount
                          : value === "CONFIRMED"
                            ? (selected.confirmedCount ?? 0)
                            : value
                              ? selected.reviewCount
                              : selected.resultCount}
                      </button>
                    ))}
                  </div>
                </header>
                <div className="min-h-0 flex-1 overflow-auto">
                  <ResultRows
                    items={rows.data?.items ?? []}
                    selected={selectedRow}
                    loading={rows.isPending}
                    errorMessage={rows.error?.message}
                    onSelect={(row) =>
                      write(
                        (url) =>
                          url.set(
                            "row",
                            row.resultId ? String(row.resultId) : rowKey(row),
                          ),
                        "push",
                      )
                    }
                  />
                  {(rowPage > 0 || rows.data?.hasNext) && (
                    <Pagination
                      page={rowPage}
                      next={rows.data?.hasNext}
                      onChange={(value) => {
                        write((url) => {
                          url.set("rowPage", String(value));
                          url.delete("row");
                        }, "push");
                      }}
                    />
                  )}
                  {selectedRow && <ResultDetail row={selectedRow} />}
                </div>
              </>
            ) : (
              <Message>
                경매일과 경매장을 선택하면 세부 결과를 볼 수 있습니다.
              </Message>
            )}
          </section>
        </TabSplit>
      </TabLayout>
    </main>
  );
}

function ResultRows({
  items,
  selected,
  loading,
  errorMessage,
  onSelect,
}: {
  items: Result[];
  selected?: Result;
  loading: boolean;
  errorMessage?: string;
  onSelect: (row: Result) => void;
}) {
  const documents = new Map<Result["documentId"], Result[]>();
  for (const row of items) {
    const document = documents.get(row.documentId);
    if (document) document.push(row);
    else documents.set(row.documentId, [row]);
  }
  const tables =
    documents.size > 0
      ? [...documents.entries()]
      : [[undefined, [] as Result[]] as const];

  return (
    <div className="space-y-2 p-3">
      {tables.map(([documentId, rows], index) => (
        <DataTable
          key={documentId ?? index}
          title={
            documentId
              ? `팩스 결과지 · ${documentId.slice(0, 8)}`
              : "경매 세부 행"
          }
          settingsKey="sales.faxAuctionResultRows"
          columns={resultColumns}
          data={rows}
          getRowId={rowKey}
          isLoading={loading}
          errorMessage={errorMessage}
          emptyMessage="조건에 맞는 세부 행이 없습니다."
          selectedRowId={selected ? rowKey(selected) : undefined}
          onRowClick={onSelect}
        />
      ))}
    </div>
  );
}

function ResultDetail({ row }: { row: Result }) {
  const checks = [...(row.reviewFields ?? []), ...(row.checks ?? [])];
  return (
    <section
      className="m-3 rounded-md border border-[#dbe3d9] p-3"
      aria-label="선택한 결과 행"
    >
      <h3 className="font-semibold">{label(row.auctionNumber)} 결과 상세</h3>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        {row.shipmentDate && (
          <div>
            <dt className="text-gray-600">출하일</dt>
            <dd>{row.shipmentDate}</dd>
          </div>
        )}
        {row.quality && (
          <div>
            <dt className="text-gray-600">품질 원문</dt>
            <dd>{row.quality}</dd>
          </div>
        )}
        <div>
          <dt className="text-gray-600">원본 위치</dt>
          <dd>
            {row.pageNumber}쪽 {row.rowNumber}행 · OCR v{row.version}
          </dd>
        </div>
        <div>
          <dt className="text-gray-600">분당 단가</dt>
          <dd>{numberLabel(row.unitPrice, "원")}</dd>
        </div>
        <div>
          <dt className="text-gray-600">경매장 원문</dt>
          <dd>{label(row.marketOriginal)}</dd>
        </div>
        <div>
          <dt className="text-gray-600">메모 원문</dt>
          <dd className="break-words whitespace-pre-wrap">{memoLabel(row)}</dd>
        </div>
        {row.effectiveItemName && row.effectiveItemName !== row.itemName && (
          <div>
            <dt className="text-gray-600">비교용 품종</dt>
            <dd>{row.effectiveItemName}</dd>
          </div>
        )}
        {row.effectiveMemo && row.effectiveMemo !== row.memo && (
          <div>
            <dt className="text-gray-600">비교용 메모</dt>
            <dd>{row.effectiveMemo}</dd>
          </div>
        )}
        <div className="break-all sm:col-span-2">
          <dt className="text-gray-600">원본 파일</dt>
          <dd>{row.originalPath}</dd>
        </div>
      </dl>
      {checks.length > 0 && (
        <p className="mt-3 text-sm text-amber-900">
          확인 항목 ·{" "}
          {checks.map((check) => reviewLabels[check] ?? check).join(", ")}
        </p>
      )}
      {row.resultId && (
        <CollectedAuctionReview key={row.resultId} resultId={row.resultId} />
      )}
    </section>
  );
}

function Message({ children }: { children: ReactNode }) {
  return (
    <p className="p-3 text-sm text-gray-600" role="status">
      {children}
    </p>
  );
}

function Pagination({
  page,
  next,
  onChange,
}: {
  page: number;
  next?: boolean;
  onChange: (page: number) => void;
}) {
  return (
    <div
      className="flex items-center gap-2 border-t border-[#dbe3d9] p-3 text-sm"
      aria-label="페이지 이동"
    >
      <button
        className={button}
        type="button"
        disabled={page === 0}
        onClick={() => onChange(page - 1)}
      >
        이전
      </button>
      <span>{page + 1}쪽</span>
      <button
        className={button}
        type="button"
        disabled={!next}
        onClick={() => onChange(page + 1)}
      >
        다음
      </button>
    </div>
  );
}
