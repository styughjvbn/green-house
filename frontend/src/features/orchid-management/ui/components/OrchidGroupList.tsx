import type { ReactNode } from "react";
import type {
  OrchidGroup,
  OrchidGroupStatusCategory,
} from "@/entities/farm/types";
import { Copy, Edit2, Trash2 } from "lucide-react";
import { StatusBadge } from "@/shared/ui/StatusBadge";
import { Button } from "@/shared/ui/primitives/button";

export default function OrchidGroupList({
  compact,
  displayedOrchidGroups,
  displayingFarmResults,
  hasActiveSearch,
  listOrchidGroupCount,
  listRef,
  listTargetLabel,
  multiSelectEnabled,
  searchLoading,
  searchScope,
  selectedOrchidGroupId,
  selectedOrchidGroupIds,
  selectedSearchGroup,
  saving,
  onCopy,
  onDelete,
  onEdit,
  onSelect,
  onSelectSearchResult,
  onToggleSelected,
}: {
  compact: boolean;
  displayedOrchidGroups: OrchidGroup[];
  displayingFarmResults: boolean;
  hasActiveSearch: boolean;
  listOrchidGroupCount: number;
  listRef: React.RefObject<HTMLDivElement | null>;
  listTargetLabel: string;
  multiSelectEnabled: boolean;
  searchLoading: boolean;
  searchScope: "CURRENT_LIST" | "FARM";
  selectedOrchidGroupId: number | null;
  selectedOrchidGroupIds: Set<number>;
  selectedSearchGroup: boolean;
  saving: boolean;
  onCopy: (orchidGroupId: number) => void;
  onDelete: (orchidGroupId: number) => void;
  onEdit: (orchidGroupId: number) => void;
  onSelect: (orchidGroupId: number) => void;
  onSelectSearchResult: (orchidGroup: OrchidGroup) => void;
  onToggleSelected: (orchidGroupId: number) => void;
}) {
  const resultVisible =
    !hasActiveSearch ||
    selectedSearchGroup ||
    searchScope === "CURRENT_LIST" ||
    !searchLoading;

  return (
    <div
      ref={listRef}
      className={`space-y-2 overflow-y-auto pr-1 ${
        compact ? "max-h-28 shrink-0" : "min-h-0 flex-1"
      }`}
    >
      {!selectedSearchGroup &&
      searchScope === "FARM" &&
      hasActiveSearch &&
      searchLoading ? (
        <p className="rounded-md bg-muted p-3 text-sm text-[#5c6a60]">
          전체 농장에서 검색 중입니다.
        </p>
      ) : null}

      {resultVisible
        ? displayedOrchidGroups.map((orchidGroup, index) => {
            const selected = multiSelectEnabled
              ? selectedOrchidGroupIds.has(orchidGroup.id)
              : orchidGroup.id === selectedOrchidGroupId;

            return (
              <div
                key={orchidGroup.id}
                data-orchid-group-id={orchidGroup.id}
                className={`cursor-pointer rounded-md border p-3 transition hover:border-primary ${
                  selected
                    ? "border-[#b9d0ff] bg-[#f5f8ff] ring-1 ring-[#b9d0ff]/40"
                    : "border-border bg-white"
                }`}
                onClick={() =>
                  multiSelectEnabled
                    ? onToggleSelected(orchidGroup.id)
                    : displayingFarmResults && hasActiveSearch
                      ? onSelectSearchResult(orchidGroup)
                      : onSelect(orchidGroup.id)
                }
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 cursor-pointer items-start gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${getStatusDotClass(
                            orchidGroup.statusCategory,
                          )}`}
                        />
                        <p className="truncate text-sm font-bold text-foreground">
                          {orchidGroup.varietyName}
                        </p>
                      </div>
                      <p className="mt-1 text-xs font-semibold text-foreground-subtle">
                        {orchidGroup.quantity}분
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                        {formatOrchidMeta(orchidGroup) || "-"}
                      </p>
                      {displayingFarmResults && hasActiveSearch ? (
                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                          {orchidGroup.houseNumber}동{" "}
                          {orchidGroup.physicalBedNumber}
                          다이 {orchidGroup.bedZoneName}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-2.5">
                    <div className="flex items-center gap-1.5">
                      <OrchidStatusBadge
                        category={orchidGroup.statusCategory}
                        value={orchidGroup.status}
                      />
                      <IconAction
                        label="복사"
                        disabled={multiSelectEnabled}
                        onClick={() => onCopy(orchidGroup.id)}
                      >
                        <Copy
                          className="h-4 w-4"
                          strokeWidth={1.8}
                          aria-hidden
                        />
                      </IconAction>
                      <IconAction
                        label="보정"
                        disabled={multiSelectEnabled}
                        onClick={() => onEdit(orchidGroup.id)}
                      >
                        <Edit2
                          className="h-4 w-4"
                          strokeWidth={1.8}
                          aria-hidden
                        />
                      </IconAction>
                      <IconAction
                        label="삭제"
                        disabled={multiSelectEnabled || saving}
                        onClick={() => onDelete(orchidGroup.id)}
                      >
                        <Trash2
                          className="h-4 w-4"
                          strokeWidth={1.8}
                          aria-hidden
                        />
                      </IconAction>
                    </div>
                    <span className="text-[10px] font-semibold text-[#9aa49e]">
                      #{index + 1}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        : null}

      {!hasActiveSearch && listOrchidGroupCount === 0 ? (
        <p className="rounded-md bg-muted p-3 text-sm text-[#5c6a60]">
          {listTargetLabel}에 등록된 난 묶음이 없습니다.
        </p>
      ) : hasActiveSearch &&
        resultVisible &&
        displayedOrchidGroups.length === 0 ? (
        <p className="rounded-md border border-[#e4e8e2] bg-muted p-3 text-sm text-[#5c6a60]">
          {selectedSearchGroup
            ? "선택한 그룹에 포함된 난 묶음이 없습니다."
            : searchScope === "CURRENT_LIST"
              ? "현재 목록에 검색 결과가 없습니다."
              : "전체 농장에 검색 결과가 없습니다."}
        </p>
      ) : null}
    </div>
  );
}

function IconAction({
  children,
  disabled = false,
  label,
  onClick,
}: {
  children: ReactNode;
  disabled?: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      aria-label={label}
      variant="outline"
      size="icon-sm"
      disabled={disabled}
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      {children}
    </Button>
  );
}

function OrchidStatusBadge({
  category,
  value,
}: {
  category: OrchidGroupStatusCategory;
  value: string;
}) {
  const tone =
    category === "NORMAL" ? "green" : category === "WARNING" ? "orange" : "red";

  return <StatusBadge tone={tone}>{value}</StatusBadge>;
}

function formatOrchidMeta(orchidGroup: OrchidGroup) {
  return [
    orchidGroup.potSize,
    orchidGroup.ageYear ? `${orchidGroup.ageYear}년생` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function getStatusDotClass(category: OrchidGroupStatusCategory) {
  if (category === "NORMAL") return "bg-primary";
  if (category === "WARNING") return "bg-[#f59e0b]";
  return "bg-[#e52d2d]";
}
