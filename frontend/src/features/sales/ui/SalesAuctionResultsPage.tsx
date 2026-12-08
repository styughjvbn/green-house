"use client";

import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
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
import { CollectedAuctionDetailPanel } from "./auction/CollectedAuctionDetailPanel";
import {
  rowKey,
  type Group,
  type ResultFilter,
} from "./auction/collectedAuctionDisplay";
import { CollectedAuctionAutoMatch } from "./auction/CollectedAuctionAutoMatch";
import { EumseongRoundFailures } from "./auction/EumseongRoundFailures";
import { TabLayout, TabSplit } from "@/shared/ui/TabLayout";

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

function pageNumber(value: string | null) {
  const page = Number(value);
  return Number.isInteger(page) && page >= 0 && page <= 2_147_483_647
    ? page
    : 0;
}

function groupKey(group: Group) {
  return JSON.stringify([group.auctionDate ?? "", group.market ?? ""]);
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
  const resultRows = rows.data?.items ?? [];
  const selectedRow =
    resultRows.find(
      (item) =>
        rowKey(item) === rowSelection ||
        (item.resultId != null && String(item.resultId) === rowSelection),
    ) ?? resultRows[0];

  function selectGroup(group: Group) {
    write((next) => {
      next.set("group", groupKey(group));
      for (const name of ["row", "rowPage", "status"]) next.delete(name);
    }, "push");
  }

  function selectStatus(value: ResultFilter) {
    if (value === status) return;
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
                <div className="flex flex-wrap gap-2">
                  <CollectedAuctionAutoMatch
                    enabled={groups.data?.sourceConfigured === true}
                  />
                  <EumseongRoundFailures
                    enabled={groups.data?.sourceConfigured === true}
                    initialDate={
                      selected?.market === "음성"
                        ? (selected.auctionDate ?? undefined)
                        : undefined
                    }
                  />
                </div>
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

          <CollectedAuctionDetailPanel
            key={selectedGroupKey}
            group={selected}
            rows={resultRows}
            selected={selectedRow}
            loading={rows.isPending}
            error={rows.error?.message}
            status={status}
            showDocumentCount={
              !status &&
              !auctionNumber &&
              rowPage === 0 &&
              rows.data?.hasNext === false
            }
            page={rowPage}
            hasNext={rows.data?.hasNext}
            onStatusChange={selectStatus}
            onSelect={(row) =>
              write(
                (url) =>
                  url.set(
                    "row",
                    row.resultId == null ? rowKey(row) : String(row.resultId),
                  ),
                "push",
              )
            }
            onPageChange={(value) =>
              write((url) => {
                url.set("rowPage", String(value));
                url.delete("row");
              }, "push")
            }
          />
        </TabSplit>
      </TabLayout>
    </main>
  );
}
