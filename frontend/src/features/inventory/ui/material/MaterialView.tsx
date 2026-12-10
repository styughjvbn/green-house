"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { Page } from "@/shared/api/page";
import { formatShortDate } from "@/shared/lib/dateFormat";
import { DataTable, type DataTableToolbar } from "@/shared/ui/DataTable";
import { DataTableCreateButton } from "@/shared/ui/DataTableCreateButton";
import {
  DetailActionButton,
  DetailCard,
  DetailHeader,
} from "@/shared/ui/DetailCard";
import { TabSplit, TabStack } from "@/shared/ui/TabLayout";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import type { Material, MaterialPayload } from "../../model/types";
import { DetailRow } from "../common/InventoryPrimitives";
import { Input } from "@/shared/ui/primitives/input";
import { NativeSelect } from "@/shared/ui/primitives/native-select";
import { Textarea } from "@/shared/ui/primitives/textarea";
import { FormField } from "@/shared/ui/FormField";
import { Button } from "@/shared/ui/primitives/button";
import { useConfirm } from "@/shared/ui/ConfirmDialog";
import { InlineError } from "@/shared/ui/InlineError";

export function MaterialView({
  toolbar,
  emptyAction,
  hasAppliedFilters = false,
  loading,
  pageData,
  selectedId,
  onSelect,
  onCreate,
  onUpdate,
  onDeactivate,
  onDelete,
  onPageChange,
  onPageSizeChange,
}: {
  toolbar: DataTableToolbar;
  emptyAction?: ReactNode;
  hasAppliedFilters?: boolean;
  loading: boolean;
  pageData: Page<Material>;
  selectedId: number;
  onSelect: (id: number) => void;
  onCreate: () => void;
  onUpdate: (materialId: number, payload: MaterialPayload) => Promise<void>;
  onDeactivate: (materialId: number) => Promise<void>;
  onDelete: (materialId: number) => Promise<void>;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  const confirm = useConfirm();
  const selected =
    pageData.content.find((item) => item.id === selectedId) ??
    pageData.content[0];
  const [editing, setEditing] = useState(false);
  const [actionError, setActionError] = useState<{
    id: number;
    message: string;
  } | null>(null);
  const [form, setForm] = useState<MaterialPayload>({
    category: selected?.category ?? "자재",
    name: selected?.name ?? "",
    manufacturer: selected?.manufacturer ?? "",
    specification: selected?.specification ?? "",
    stockQuantity: selected?.stockQuantity ?? "",
    storageLocation: selected?.storageLocation ?? "",
    usage: selected?.usage ?? "",
  });
  const columns = useMemo<ColumnDef<Material, unknown>[]>(
    () => [
      {
        accessorKey: "code",
        header: "자재코드",
        size: 110,
        meta: { cellClassName: "font-semibold text-[#16793a]" },
      },
      { accessorKey: "category", header: "종류", size: 90 },
      {
        accessorKey: "name",
        header: "자재명",
        size: 180,
        meta: { cellClassName: "font-semibold" },
      },
      { accessorKey: "manufacturer", header: "제조사", size: 130 },
      { accessorKey: "specification", header: "규격/용량", size: 140 },
      { accessorKey: "storageLocation", header: "보관 위치", size: 130 },
      {
        accessorKey: "status",
        header: "상태",
        cell: ({ row }) => (
          <StatusBadge
            tone={row.original.status === "ACTIVE" ? "green" : "gray"}
          >
            {row.original.status === "ACTIVE" ? "활성" : "비활성"}
          </StatusBadge>
        ),
        size: 90,
      },
      {
        accessorKey: "registeredAt",
        header: "등록일",
        cell: ({ row }) => formatShortDate(row.original.registeredAt),
        size: 100,
      },
    ],
    [],
  );
  return (
    <TabStack>
      <TabSplit columns="lg:grid-cols-[minmax(0,1fr)_22rem]" gap="gap-3">
        <DataTable
          toolbar={toolbar}
          emptyAction={emptyAction}
          hasAppliedFilters={hasAppliedFilters}
          actions={
            <DataTableCreateButton onClick={onCreate}>
              새 자재 등록
            </DataTableCreateButton>
          }
          columns={columns}
          data={pageData.content}
          emptyMessage="등록된 자재가 없습니다."
          filteredEmptyMessage="조건에 맞는 자재가 없습니다."
          getRowId={(row) => String(row.id)}
          isLoading={loading}
          pageIndex={pageData.page}
          pageSize={pageData.size}
          pageSizeOptions={[10, 20, 50]}
          selectedRowId={selected == null ? null : String(selected.id)}
          settingsKey="inventory.materials"
          title="자재 목록"
          totalLabel={`총 ${pageData.totalElements.toLocaleString()}개`}
          totalPages={pageData.totalPages}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
          onRowClick={(row) => {
            setEditing(false);
            onSelect(row.id);
          }}
        />

        {selected ? (
          <DetailCard>
            <DetailHeader
              eyebrow="자재 상세"
              title={selected.name}
              actions={
                <>
                  <DetailActionButton
                    icon={Trash2}
                    tone="danger"
                    onClick={async () => {
                      if (
                        !(await confirm({
                          title: "이 자재를 삭제할까요?",
                          confirmLabel: "삭제",
                          tone: "destructive",
                        }))
                      )
                        return;
                      setActionError(null);
                      void onDelete(selected.id).catch((error: Error) => {
                        setActionError({
                          id: selected.id,
                          message: error.message,
                        });
                      });
                    }}
                  >
                    삭제
                  </DetailActionButton>
                  {selected.status === "ACTIVE" ? (
                    <DetailActionButton
                      tone="danger"
                      onClick={() => {
                        setActionError(null);
                        void onDeactivate(selected.id).catch((error: Error) => {
                          setActionError({
                            id: selected.id,
                            message: error.message,
                          });
                        });
                      }}
                    >
                      비활성화
                    </DetailActionButton>
                  ) : null}
                  <DetailActionButton
                    icon={Pencil}
                    onClick={() => {
                      if (editing) {
                        setEditing(false);
                        return;
                      }

                      setForm({
                        category: selected.category,
                        name: selected.name,
                        manufacturer: selected.manufacturer,
                        specification: selected.specification,
                        stockQuantity: selected.stockQuantity,
                        storageLocation: selected.storageLocation,
                        usage: selected.usage,
                      });
                      setEditing(true);
                    }}
                  >
                    {editing ? "취소" : "수정"}
                  </DetailActionButton>
                </>
              }
            />
            {actionError?.id === selected.id ? (
              <InlineError className="mx-4 mt-3">
                {actionError.message}
              </InlineError>
            ) : null}
            {editing ? (
              <form
                className="grid gap-3 p-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  setActionError(null);
                  void onUpdate(selected.id, form)
                    .then(() => setEditing(false))
                    .catch((error: Error) => {
                      setActionError({
                        id: selected.id,
                        message: error.message,
                      });
                    });
                }}
              >
                <DetailRow label="자재코드" value={selected.code} />
                <FormField label="종류">
                  <NativeSelect
                    className="h-9"
                    value={form.category}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        category: event.target
                          .value as MaterialPayload["category"],
                      }))
                    }
                  >
                    <option value="자재">자재</option>
                    <option value="농약">농약</option>
                    <option value="비료">비료</option>
                  </NativeSelect>
                </FormField>
                <FormField label="자재명">
                  <Input
                    className="h-9"
                    required
                    value={form.name}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        name: event.target.value,
                      }))
                    }
                  />
                </FormField>
                <FormField label="제조사">
                  <Input
                    className="h-9"
                    value={form.manufacturer}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        manufacturer: event.target.value,
                      }))
                    }
                  />
                </FormField>
                <FormField label="규격/용량">
                  <Input
                    className="h-9"
                    value={form.specification}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        specification: event.target.value,
                      }))
                    }
                  />
                </FormField>
                <FormField label="현재 수량">
                  <Input
                    className="h-9"
                    value={form.stockQuantity}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        stockQuantity: event.target.value,
                      }))
                    }
                  />
                </FormField>
                <FormField label="보관 위치">
                  <Input
                    className="h-9"
                    value={form.storageLocation}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        storageLocation: event.target.value,
                      }))
                    }
                  />
                </FormField>
                <label className="space-y-1 text-xs font-semibold text-[#425047]">
                  <span>사용 방법</span>
                  <Textarea
                    value={form.usage}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        usage: event.target.value,
                      }))
                    }
                  />
                </label>
                <div className="flex justify-end">
                  <Button type="submit">저장</Button>
                </div>
              </form>
            ) : (
              <dl className="mt-3 space-y-1 px-4 pb-3">
                <DetailRow label="자재코드" value={selected.code} />
                <DetailRow label="종류" value={selected.category} />
                <DetailRow label="자재명" value={selected.name} />
                <DetailRow label="제조사" value={selected.manufacturer} />
                <DetailRow label="규격/용량" value={selected.specification} />
                <DetailRow label="현재 수량" value={selected.stockQuantity} />
                <DetailRow label="사용 방법" value={selected.usage} />
                <DetailRow label="보관 위치" value={selected.storageLocation} />
                <DetailRow
                  label="상태"
                  value={
                    <StatusBadge
                      tone={selected.status === "ACTIVE" ? "green" : "gray"}
                    >
                      {selected.status === "ACTIVE" ? "활성" : "비활성"}
                    </StatusBadge>
                  }
                />
                <DetailRow label="등록일" value={selected.registeredAt} />
                <DetailRow label="수정일" value={selected.updatedAt} />
              </dl>
            )}
          </DetailCard>
        ) : null}
      </TabSplit>
    </TabStack>
  );
}
