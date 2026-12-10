"use client";

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import type { House, OrchidGroup } from "@/entities/farm/types";
import { useFarmBedViewportCache } from "@/entities/farm/model/useFarmBedViewportCache";
import type { ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/shared/ui/primitives/dialog";
import { Button } from "@/shared/ui/primitives/button";
import {
  buildTargetTree,
  countSelectedGroups,
  filterTargetTree,
  selectionState,
} from "./farmSelectionTree";
import {
  FarmSelectionBedCarousel,
  SelectionCheckbox,
} from "./FarmSelectionBedCarousel";

export type FarmSelectionContext = {
  keyword: string;
  setKeyword: (value: string) => void;
  selectedIds: Set<number>;
  selectableIds: Set<number>;
  toggleIds: (ids: number[]) => void;
};

export function FarmGroupSelectionDialog({
  groups,
  houses,
  initialSelectedIds,
  initialKeyword = "",
  onClose,
  onConfirm,
  title,
  description,
  searchPlaceholder = "위치, 품종 또는 그룹 이름 검색",
  renderQuickSelection,
  onManualSelection,
  loading = false,
  error,
  onRetry,
}: {
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  groups: OrchidGroup[];
  houses: House[];
  initialSelectedIds: Set<number>;
  initialKeyword?: string;
  onClose: () => void;
  onConfirm: (selectedIds: Set<number>) => void;
  title: string;
  description: string;
  searchPlaceholder?: string;
  renderQuickSelection?: (context: FarmSelectionContext) => ReactNode;
  onManualSelection?: () => void;
}) {
  const [selectedIds, setSelectedIds] = useState(
    () => new Set(initialSelectedIds),
  );
  const [keyword, setKeyword] = useState(initialKeyword);
  const [houseNavigation, setHouseNavigation] = useState<{
    houseId: number;
  } | null>(null);
  const [returnFocus] = useState(() =>
    typeof document === "undefined"
      ? null
      : (document.activeElement as HTMLElement | null),
  );
  const selectedGroups = groups.filter((group) => selectedIds.has(group.id));
  const tree = useMemo(() => buildTargetTree(groups, houses), [groups, houses]);
  const visibleTree = useMemo(
    () => filterTargetTree(tree, keyword),
    [keyword, tree],
  );
  const { bedOrder, bedsById, loadAround } = useFarmBedViewportCache(
    houses[0]?.physicalBeds[0]?.id ?? null,
  );
  const visibleGroupIds = useMemo(
    () =>
      new Set(
        visibleTree.flatMap((house) => house.groups.map((group) => group.id)),
      ),
    [visibleTree],
  );
  const selectedQuantity = selectedGroups.reduce(
    (sum, group) => sum + group.quantity,
    0,
  );
  const selectedZoneCount = new Set(
    selectedGroups.map((group) => group.bedZoneId),
  ).size;
  const selectableIds = useMemo(
    () => new Set(groups.map((group) => group.id)),
    [groups],
  );
  const normalizedKeyword = keyword.trim().toLocaleLowerCase("ko");
  const firstSearchHouseId = normalizedKeyword ? visibleTree[0]?.id : null;
  const targetHouseNavigation = useMemo(
    () =>
      houseNavigation ??
      (firstSearchHouseId != null ? { houseId: firstSearchHouseId } : null),
    [firstSearchHouseId, houseNavigation, normalizedKeyword],
  );

  function updateKeyword(value: string) {
    setHouseNavigation(null);
    setKeyword(value);
  }

  function toggleIds(targetIds: number[]) {
    const availableIds = targetIds.filter((id) => selectableIds.has(id));
    const shouldSelect = availableIds.some((id) => !selectedIds.has(id));
    setSelectedIds((current) => {
      const next = new Set(current);
      availableIds.forEach((id) => {
        if (shouldSelect) next.add(id);
        else next.delete(id);
      });
      return next;
    });
  }

  function toggleGroups(targetGroups: OrchidGroup[]) {
    onManualSelection?.();
    toggleIds(targetGroups.map((group) => group.id));
  }

  return (
    <div onMouseDown={(event) => event.stopPropagation()}>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <DialogContent
          onEscapeKeyDown={(event) => event.stopPropagation()}
          showCloseButton={false}
          overlayClassName="z-[1200]"
          className="z-[1201] flex h-[calc(100dvh-3rem)] max-h-[calc(100dvh-3rem)] w-[calc(100%-2rem)] max-w-6xl flex-col overflow-hidden rounded-lg bg-muted"
          onMouseDown={(event) => event.stopPropagation()}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (returnFocus?.isConnected) returnFocus.focus();
          }}
        >
          <header className="flex shrink-0 items-end justify-between gap-3 border-b border-border bg-white px-5 py-1.5">
            <div className="flex min-w-0 flex-col gap-0 sm:flex-row sm:gap-2">
              <DialogTitle className="text-lg font-bold text-foreground">
                {title}
              </DialogTitle>
              <DialogDescription className="mt-1 text-sm text-neutral">
                {description}
              </DialogDescription>
            </div>
            <button
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#d9dfda] text-[#435047] hover:bg-muted"
              type="button"
              aria-label="닫기"
              onClick={onClose}
            >
              <X className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            </button>
          </header>

          <div className="shrink-0 space-y-3 border-b border-border bg-white px-3 py-2">
            <label className="relative block">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#718077]"
                aria-hidden="true"
              />
              <input
                autoFocus
                className="w-full rounded-md border border-input bg-white py-1.5 pr-3 pl-9 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                placeholder={searchPlaceholder}
                aria-label="난 묶음 검색"
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.preventDefault();
                }}
                value={keyword}
                onChange={(event) => updateKeyword(event.target.value)}
              />
            </label>

            {renderQuickSelection?.({
              keyword,
              setKeyword: updateKeyword,
              selectedIds,
              selectableIds,
              toggleIds,
            })}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {error ? (
              <p role="alert">
                {error}{" "}
                {onRetry ? (
                  <button type="button" className="underline" onClick={onRetry}>
                    다시 조회
                  </button>
                ) : null}
              </p>
            ) : loading ? (
              <p role="status">난 묶음 확인 중</p>
            ) : visibleTree.length > 0 ? (
              <div className="space-y-4">
                <section>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-foreground-subtle">
                      동 선택
                    </p>
                    <p className="text-xs text-[#718077]">
                      {visibleTree[0].number}동 →{" "}
                      {visibleTree[visibleTree.length - 1].number}동
                    </p>
                  </div>
                  <div className="overflow-x-auto pb-1">
                    <div className="flex min-w-max gap-2">
                      {visibleTree.map((house) => {
                        const originalHouse =
                          tree.find((item) => item.id === house.id) ?? house;
                        const selectedCount = countSelectedGroups(
                          originalHouse.groups,
                          selectedIds,
                        );
                        const searching = normalizedKeyword.length > 0;
                        return (
                          <div
                            className="flex min-w-32 items-center gap-2 rounded-md border border-[#d7dfd5] bg-white p-2"
                            key={house.id}
                          >
                            <SelectionCheckbox
                              label={`${house.number}동 전체`}
                              {...selectionState(house.groups, selectedIds)}
                              disabled={house.groups.length === 0}
                              onChange={() => {
                                toggleGroups(house.groups);
                                setHouseNavigation({ houseId: house.id });
                              }}
                            />
                            <button
                              type="button"
                              aria-label={`${house.number}동 배치 보기`}
                              className="flex flex-1 flex-col items-start rounded text-left focus-visible:outline-2 focus-visible:outline-primary"
                              onClick={() =>
                                setHouseNavigation({ houseId: house.id })
                              }
                            >
                              <span className="flex-end flex items-end gap-1 text-sm font-bold text-[#26352b]">
                                {house.number}동
                                {selectedCount > 0 ? (
                                  <span className="text-[11px] font-semibold text-[#3d6f91]">
                                    {selectedCount}개 선택
                                  </span>
                                ) : null}
                              </span>
                              <span className="text-[11px] text-[#718077]">
                                {searching
                                  ? `검색 ${house.groups.length}개 · `
                                  : ""}
                                전체 {originalHouse.groups.length}개
                              </span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </section>

                <section>
                  <FarmSelectionBedCarousel
                    bedOrder={bedOrder}
                    bedsById={bedsById}
                    selectedIds={selectedIds}
                    visibleGroupIds={visibleGroupIds}
                    groupsById={
                      new Map(groups.map((group) => [group.id, group]))
                    }
                    houseNavigation={targetHouseNavigation}
                    onViewportIndexChange={loadAround}
                    onToggleGroups={toggleGroups}
                  />
                </section>
              </div>
            ) : (
              <div className="rounded-md border border-[#d7dfd5] bg-white px-4 py-12 text-center text-sm text-muted-foreground">
                검색 결과가 없습니다.
              </div>
            )}
          </div>

          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-white px-5 py-1.5">
            <div>
              <p className="text-sm font-bold text-[#26352b]">
                {selectedGroups.length}묶음 · {selectedQuantity}분
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {selectedZoneCount}개 구역에서 선택
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                disabled={selectedIds.size === 0}
                type="button"
                onClick={() => {
                  onManualSelection?.();
                  setSelectedIds(new Set());
                }}
              >
                선택 초기화
              </Button>
              <Button
                disabled={loading || !!error || selectedGroups.length === 0}
                type="button"
                onClick={() =>
                  onConfirm(new Set(selectedGroups.map((group) => group.id)))
                }
              >
                대상 확정
              </Button>
            </div>
          </footer>
        </DialogContent>
      </Dialog>
    </div>
  );
}
