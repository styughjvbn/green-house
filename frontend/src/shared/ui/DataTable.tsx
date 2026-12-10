"use client";

import type { ReactNode, TouchEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnOrderState,
  type ColumnSizingState,
  type Header,
  type Row,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp } from "lucide-react";
import { PaginationControls } from "@/shared/ui/PaginationControls";
import { EmptyListState } from "./EmptyListState";
import {
  DataTableColumnMenu,
  ROW_NUMBER_COLUMN_ID,
  ensureRowNumberColumnOrder,
  fitColumnToContent,
  readColumnSettings,
  writeColumnSettings,
} from "./DataTableColumnMenu";

export type DataTableToolbar =
  | ReactNode
  | ((columnSettings: ReactNode) => ReactNode);

/** headerToolbar는 머리글 전체를 직접 그리므로 actions와 함께 받지 않는다. */
type DataTableHeaderProps =
  | { actions?: ReactNode; headerToolbar?: undefined }
  | {
      actions?: never;
      headerToolbar: (
        columnSettings: ReactNode,
        heading: ReactNode,
      ) => ReactNode;
    };

type DataTableProps<TData> = DataTableHeaderProps & {
  columns: ColumnDef<TData, unknown>[];
  data: TData[];
  emptyAction?: ReactNode;
  emptyMessage: string;
  filteredEmptyMessage?: string;
  hasAppliedFilters?: boolean;
  errorMessage?: string | null;
  getRowId?: (row: TData) => string;
  isLoading?: boolean;
  manualSorting?: boolean;
  onRowClick?: (row: TData) => void;
  onSortingChange?: (sorting: SortingState) => void;
  pageIndex?: number;
  pageSize?: number;
  pageSizeOptions?: number[];
  selectedRowId?: string | null;
  settingsKey: string;
  sorting?: SortingState;
  title: ReactNode;
  toolbar?: DataTableToolbar;
  totalLabel?: string;
  totalPages?: number;
  onPageChange?: (pageIndex: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
};

const ROW_NUMBER_COLUMN_SIZE = 40;

export function DataTable<TData>({
  actions,
  columns,
  data,
  emptyAction,
  emptyMessage,
  filteredEmptyMessage,
  hasAppliedFilters = false,
  errorMessage = null,
  getRowId,
  headerToolbar,
  isLoading = false,
  manualSorting = true,
  onRowClick,
  onSortingChange,
  pageIndex,
  pageSize,
  pageSizeOptions = [10, 20, 50],
  selectedRowId,
  settingsKey,
  sorting = [],
  title,
  toolbar,
  totalLabel,
  totalPages,
  onPageChange,
  onPageSizeChange,
}: DataTableProps<TData>) {
  const tableBodyRef = useRef<HTMLDivElement | null>(null);
  const resizeTouchRef = useRef<{ columnId: string; time: number } | null>(
    null,
  );
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [columnOrder, setColumnOrder] = useState<ColumnOrderState>([]);
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({});
  const [restoredSettingsKey, setRestoredSettingsKey] = useState<string | null>(
    null,
  );
  const rowNumberOffset =
    pageIndex != null && pageSize != null ? pageIndex * pageSize : 0;
  const tableColumns = useMemo<ColumnDef<TData, unknown>[]>(
    () => [
      {
        id: ROW_NUMBER_COLUMN_ID,
        header: "No.",
        size: ROW_NUMBER_COLUMN_SIZE,
        minSize: 10,
        maxSize: 96,
        enableSorting: false,
        enableResizing: true,
        cell: ({ row }) => rowNumberOffset + row.index + 1,
        meta: {
          align: "right",
          cellClassName: "font-semibold text-[#8a968d]",
          headerClassName: "text-[#7b877f]",
          hideable: true,
          reorderable: false,
        },
      },
      ...columns,
    ],
    [columns, rowNumberOffset],
  );

  const table = useReactTable({
    data,
    enableSorting: Boolean(onSortingChange),
    columns: tableColumns,
    getCoreRowModel: getCoreRowModel(),
    getRowId,
    manualSorting,
    columnResizeMode: "onChange",
    state: {
      columnOrder,
      columnSizing,
      columnVisibility,
      sorting,
    },
    onColumnOrderChange: setColumnOrder,
    onColumnSizingChange: setColumnSizing,
    onColumnVisibilityChange: setColumnVisibility,
    onSortingChange: (updater) => {
      if (!onSortingChange) {
        return;
      }
      onSortingChange(
        typeof updater === "function" ? updater(sorting) : updater,
      );
    },
  });

  useEffect(() => {
    const settings = readColumnSettings(settingsKey);
    setColumnVisibility(settings.columnVisibility ?? {});
    setColumnOrder(ensureRowNumberColumnOrder(settings.columnOrder ?? []));
    setColumnSizing(settings.columnSizing ?? {});
    setRestoredSettingsKey(settingsKey);
  }, [settingsKey]);

  useEffect(() => {
    if (restoredSettingsKey !== settingsKey) {
      return;
    }
    writeColumnSettings(settingsKey, {
      columnOrder: ensureRowNumberColumnOrder(columnOrder),
      columnSizing,
      columnVisibility,
    });
  }, [
    columnOrder,
    columnSizing,
    columnVisibility,
    restoredSettingsKey,
    settingsKey,
  ]);

  function handleResizeTouchStart(
    event: TouchEvent<HTMLButtonElement>,
    header: Header<TData, unknown>,
  ) {
    const now = Date.now();
    const lastTouch = resizeTouchRef.current;
    const isDoubleTap =
      lastTouch?.columnId === header.column.id && now - lastTouch.time < 320;

    if (isDoubleTap) {
      event.preventDefault();
      event.stopPropagation();
      resizeTouchRef.current = null;
      fitColumnToContent(tableBodyRef.current, table, header.column);
      return;
    }

    resizeTouchRef.current = {
      columnId: header.column.id,
      time: now,
    };
    header.getResizeHandler()(event);
  }

  const hasPagination =
    pageIndex != null && pageSize != null && totalPages != null && onPageChange;
  const columnSettings = (
    <DataTableColumnMenu iconOnly label="목록 설정" table={table} />
  );
  const heading = (
    <div className="flex h-8 min-w-0 items-center gap-2">
      <h2 className="min-w-0 text-base font-bold text-foreground">{title}</h2>
      {totalLabel ? (
        <span className="text-xs font-semibold whitespace-nowrap text-primary">
          {totalLabel}
        </span>
      ) : null}
    </div>
  );

  return (
    <section className="flex h-full min-h-0 min-w-0 flex-col rounded-md border border-border bg-white shadow-sm">
      <div className={`shrink-0 border-b border-border-subtle px-3 py-2`}>
        {headerToolbar ? (
          headerToolbar(columnSettings, heading)
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            {heading}
            <div className="ml-auto flex max-w-full shrink-0 flex-wrap items-center justify-end gap-3">
              {actions}
              {typeof toolbar !== "function" ? (
                <DataTableColumnMenu table={table} />
              ) : null}
            </div>
          </div>
        )}
        {toolbar ? (
          <div className="mt-2">
            {typeof toolbar === "function" ? toolbar(columnSettings) : toolbar}
          </div>
        ) : null}
      </div>

      <div ref={tableBodyRef} className="min-h-0 flex-1 overflow-auto bg-white">
        <table
          className="w-full table-fixed border-collapse text-left text-xs"
          style={{
            minWidth: `${table.getCenterTotalSize()}px`,
          }}
        >
          <colgroup>
            {table.getVisibleLeafColumns().map((column) => (
              <col
                key={column.id}
                style={{
                  maxWidth: `${column.getSize()}px`,
                  width: `${column.getSize()}px`,
                }}
              />
            ))}
            <col />
          </colgroup>
          <thead className="sticky top-0 bg-muted text-[#4b584f]">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const meta = header.column.columnDef.meta;
                  const sorted = header.column.getIsSorted();
                  const resizing = header.column.getIsResizing();
                  return (
                    <th
                      key={header.id}
                      data-column-id={header.column.id}
                      className={[
                        "relative border-r border-b border-[#e6ebe3] px-2.5 py-2.5 font-semibold whitespace-nowrap last:border-r-0",
                        alignClass(meta?.align),
                        meta?.headerClassName,
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      style={{
                        maxWidth: `${header.getSize()}px`,
                        width: `${header.getSize()}px`,
                      }}
                    >
                      <span className="block max-w-full overflow-hidden text-ellipsis whitespace-nowrap">
                        <button
                          className="inline-flex min-h-0 w-max max-w-none items-center gap-1 whitespace-nowrap"
                          data-column-content={header.column.id}
                          type="button"
                          disabled={!header.column.getCanSort()}
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                          {sorted === "asc" ? (
                            <ArrowUp className="h-3.5 w-3.5" />
                          ) : sorted === "desc" ? (
                            <ArrowDown className="h-3.5 w-3.5" />
                          ) : null}
                        </button>
                      </span>
                      {header.column.getCanResize() ? (
                        <button
                          className={`group absolute top-0 right-0 h-full w-2 cursor-col-resize touch-none ${
                            resizing ? "bg-primary/10" : ""
                          }`}
                          type="button"
                          aria-label="컬럼 너비 조절"
                          onDoubleClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            fitColumnToContent(
                              tableBodyRef.current,
                              table,
                              header.column,
                            );
                          }}
                          onMouseDown={header.getResizeHandler()}
                          onTouchStart={(event) =>
                            handleResizeTouchStart(event, header)
                          }
                        >
                          <span
                            className={`absolute top-1/2 left-1/2 h-6 -translate-x-1/2 -translate-y-1/2 rounded-full transition ${
                              resizing
                                ? "w-1 bg-primary"
                                : "w-[2px] bg-[#aebbac] group-hover:w-1 group-hover:bg-primary"
                            }`}
                          />
                        </button>
                      ) : null}
                    </th>
                  );
                })}
                <th className="border-b border-[#e6ebe3] bg-muted" />
              </tr>
            ))}
          </thead>
          <tbody>
            {isLoading ? (
              <StateRow colSpan={table.getVisibleLeafColumns().length + 1}>
                불러오는 중입니다.
              </StateRow>
            ) : errorMessage ? (
              <StateRow colSpan={table.getVisibleLeafColumns().length + 1}>
                {errorMessage}
              </StateRow>
            ) : table.getRowModel().rows.length === 0 ? (
              <StateRow colSpan={table.getVisibleLeafColumns().length + 1}>
                <EmptyListState
                  message={emptyMessage}
                  filteredMessage={filteredEmptyMessage}
                  hasAppliedFilters={hasAppliedFilters}
                  action={emptyAction}
                />
              </StateRow>
            ) : (
              table
                .getRowModel()
                .rows.map((row) => (
                  <DataTableRow
                    key={row.id}
                    row={row}
                    selected={selectedRowId === row.id}
                    onClick={onRowClick}
                  />
                ))
            )}
          </tbody>
        </table>
      </div>

      {hasPagination ? (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border-subtle px-3 py-2.5">
          <PaginationControls
            nextLabel="다음"
            pageCount={totalPages}
            pageIndex={pageIndex}
            pageSize={pageSize}
            pageSizeOptions={pageSizeOptions}
            previousLabel="이전"
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
          />
        </div>
      ) : null}
    </section>
  );
}

function DataTableRow<TData>({
  row,
  selected,
  onClick,
}: {
  row: Row<TData>;
  selected: boolean;
  onClick?: (row: TData) => void;
}) {
  return (
    <tr
      className={`border-b border-border-subtle hover:bg-secondary ${
        selected ? "bg-success-soft" : ""
      } ${onClick ? "cursor-pointer" : ""}`}
      onClick={() => onClick?.(row.original)}
    >
      {row.getVisibleCells().map((cell) => {
        const meta = cell.column.columnDef.meta;
        return (
          <td
            key={cell.id}
            data-column-id={cell.column.id}
            className={[
              "min-w-0 overflow-hidden border-r border-border-subtle px-2.5 py-2.5 last:border-r-0",
              alignClass(meta?.align),
              meta?.cellClassName,
            ]
              .filter(Boolean)
              .join(" ")}
            style={{
              maxWidth: `${cell.column.getSize()}px`,
              width: `${cell.column.getSize()}px`,
            }}
          >
            <span className="block max-w-full overflow-hidden text-ellipsis whitespace-nowrap">
              <span
                className="inline-block w-max max-w-none"
                data-column-content={cell.column.id}
              >
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </span>
            </span>
          </td>
        );
      })}
      <td className="border-b border-border-subtle" />
    </tr>
  );
}

function StateRow({
  children,
  colSpan,
}: {
  children: ReactNode;
  colSpan: number;
}) {
  return (
    <tr>
      <td
        className="py-14 text-center text-sm text-muted-foreground"
        colSpan={colSpan}
      >
        {children}
      </td>
    </tr>
  );
}

function alignClass(align?: "left" | "center" | "right") {
  if (align === "right") {
    return "text-right";
  }
  if (align === "center") {
    return "text-center";
  }
  return "";
}
