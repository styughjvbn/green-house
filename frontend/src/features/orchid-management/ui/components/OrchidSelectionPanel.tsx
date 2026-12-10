"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { BedZone, House, OrchidGroup } from "@/entities/farm/types";
import { formatPotSize } from "@/entities/farm/potSizes";
import {
  Clipboard,
  ListChecks,
  LoaderCircle,
  Move,
  RefreshCcw,
  Search,
} from "lucide-react";
import {
  getDerivedOrchidGroupMembers,
  getDerivedOrchidGroups,
  getOrchidGroupCollections,
  searchOrchidGroups,
} from "../../api/orchidManagementApi";
import { findBedZone } from "../../lib/orchidManagementUtils";
import type {
  MutationMode,
  MapCellRangePick,
  MutationPayload,
  DerivedOrchidGroup,
  OrchidManagementSearchState,
  OrchidGroupCollection,
  OrchidListSelection,
} from "../../model/types";
import ActionButton from "./ActionButton";
import CopiedOrchidGroupPanel from "./CopiedOrchidGroupPanel";
import OrchidGroupList from "./OrchidGroupList";
import OrchidGroupMutationPanel from "./OrchidGroupMutationPanel";
import {
  formatDerivedSearchGroupLabel,
  handleHorizontalWheel,
  matchesCurrentListSearch,
  matchesSearchText,
  sortOrchidGroupsByMapOrder,
  toSearchGroupMessage,
} from "./orchidSelectionPanelUtils";

// 구역·묶음 단위 실사 흐름으로 개편하기 전까지 진입점을 숨긴다.
const STOCK_COUNT_ENABLED = false;

export default function OrchidSelectionPanel({
  copiedOrchidGroup,
  errorMessage,
  hasActiveSearch,
  house,
  listSelection,
  mutationMode,
  pasteSourceOrchidGroup,
  resolvedZone,
  saving,
  selectedOrchidGroup,
  searchFilters,
  searchLoading,
  searchResults,
  mapCellRangePick,
  multiSelectEnabled,
  selectedOrchidGroupIds,
  onCancelMutation,
  onClearCopiedOrchidGroup,
  onCopyOrchidGroup,
  onCreate,
  onDelete,
  onEdit,
  onOpenEdit,
  onOpenMovementRecord,
  onOpenReconciliation,
  onOpenPaste,
  onOpenWorkRecord,
  onSelectOrchidGroup,
  onSelectSearchResult,
  onSearchGroupSelectionChange,
  onStartMapCellRangePick,
  onSyncMapCellRangePick,
  onToggleMultiSelect,
  onUpdateSearchFilter,
}: {
  copiedOrchidGroup: OrchidGroup | null;
  errorMessage: string | null;
  hasActiveSearch: boolean;
  house: House;
  listSelection: OrchidListSelection;
  mutationMode: MutationMode;
  pasteSourceOrchidGroup: OrchidGroup | null;
  resolvedZone: BedZone | null;
  saving: boolean;
  selectedOrchidGroup: OrchidGroup | null;
  searchFilters: OrchidManagementSearchState;
  searchLoading: boolean;
  searchResults: OrchidGroup[];
  mapCellRangePick: MapCellRangePick;
  multiSelectEnabled: boolean;
  selectedOrchidGroupIds: Set<number>;
  onCancelMutation: () => void;
  onClearCopiedOrchidGroup: () => void;
  onCopyOrchidGroup: (orchidGroupId: number) => void;
  onCreate: (payload: MutationPayload) => Promise<void>;
  onDelete: (orchidGroupId: number) => Promise<void>;
  onEdit: (payload: MutationPayload) => Promise<void>;
  onOpenEdit: (orchidGroupId: number) => void;
  onOpenMovementRecord: () => void;
  onOpenReconciliation: () => void;
  onOpenPaste: () => void;
  onOpenWorkRecord: () => void;
  onSelectOrchidGroup: (orchidGroupId: number) => void;
  onSelectSearchResult: (orchidGroup: OrchidGroup) => void;
  onSearchGroupSelectionChange: (orchidGroupIds: number[] | null) => void;
  onStartMapCellRangePick: (options: {
    endCell: string;
    excludeOrchidGroupId?: number | null;
    maxCell: number;
    startCell: string;
    targetBedZoneId: number | null;
  }) => void;
  onSyncMapCellRangePick: (options: {
    endCell: string;
    excludeOrchidGroupId?: number | null;
    maxCell: number;
    startCell: string;
    targetBedZoneId: number;
  }) => void;
  onToggleMultiSelect: () => void;
  onUpdateSearchFilter: <K extends keyof OrchidManagementSearchState>(
    field: K,
    value: OrchidManagementSearchState[K],
  ) => void;
}) {
  const [searchScope, setSearchScope] = useState<"CURRENT_LIST" | "FARM">(
    "CURRENT_LIST",
  );
  const [derivedSearchGroups, setDerivedSearchGroups] = useState<
    DerivedOrchidGroup[]
  >([]);
  const [userSearchGroups, setUserSearchGroups] = useState<
    OrchidGroupCollection[]
  >([]);
  const [searchGroupsLoading, setSearchGroupsLoading] = useState(true);
  const [searchGroupLoadingKey, setSearchGroupLoadingKey] = useState<
    string | null
  >(null);
  const [selectedSearchGroup, setSelectedSearchGroup] = useState<{
    key: string;
    label: string;
    members: OrchidGroup[];
    type: "DERIVED" | "COLLECTION";
  } | null>(null);
  const [allFarmOrchidGroups, setAllFarmOrchidGroups] = useState<
    OrchidGroup[] | null
  >(null);
  const [searchGroupError, setSearchGroupError] = useState<string | null>(null);
  const orchidGroupListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([getDerivedOrchidGroups(), getOrchidGroupCollections()])
      .then(([derivedGroups, collections]) => {
        if (cancelled) return;
        setDerivedSearchGroups(derivedGroups);
        setUserSearchGroups(collections);
      })
      .catch((error: unknown) => {
        if (!cancelled) setSearchGroupError(toSearchGroupMessage(error));
      })
      .finally(() => {
        if (!cancelled) setSearchGroupsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);
  const listZone =
    listSelection.type === "BED_ZONE"
      ? (findBedZone(house, listSelection.bedZoneId)?.zone ?? null)
      : null;
  const listPhysicalBed =
    listSelection.type === "PHYSICAL_BED"
      ? (house.physicalBeds.find(
          (bed) => bed.id === listSelection.physicalBedId,
        ) ?? null)
      : null;
  const selectedHouse = listSelection.type === "HOUSE";
  const orchidGroups = useMemo(
    () =>
      listZone
        ? listZone.orchidGroups
        : listPhysicalBed
          ? listPhysicalBed.bedZones.flatMap((bedZone) => bedZone.orchidGroups)
          : selectedHouse
            ? house.physicalBeds.flatMap((bed) =>
                bed.bedZones.flatMap((bedZone) => bedZone.orchidGroups),
              )
            : [],
    [house.physicalBeds, listPhysicalBed, listZone, selectedHouse],
  );
  const sortedOrchidGroups = useMemo(
    () => sortOrchidGroupsByMapOrder(orchidGroups, house),
    [house, orchidGroups],
  );
  const allHouseOrchidGroups = house.physicalBeds.flatMap((bed) =>
    bed.bedZones.flatMap((bedZone) => bedZone.orchidGroups),
  );
  const selectedOrchidGroupOutsideViewport =
    selectedOrchidGroup != null &&
    !allHouseOrchidGroups.some(
      (orchidGroup) => orchidGroup.id === selectedOrchidGroup.id,
    );
  const currentListSearchResults = hasActiveSearch
    ? sortedOrchidGroups.filter((orchidGroup) =>
        matchesCurrentListSearch(orchidGroup, searchFilters),
      )
    : sortedOrchidGroups;
  const relatedDerivedGroups = useMemo(
    () =>
      hasActiveSearch
        ? derivedSearchGroups.filter((group) =>
            matchesSearchText(
              [
                group.varietyName,
                group.genus,
                group.ageYear == null ? "년생 미지정" : `${group.ageYear}년생`,
                formatPotSize(group.potSizeCode, group.potSize),
              ],
              searchFilters.keyword,
            ),
          )
        : [],
    [derivedSearchGroups, hasActiveSearch, searchFilters.keyword],
  );
  const relatedUserGroups = useMemo(
    () =>
      hasActiveSearch
        ? userSearchGroups.filter((group) =>
            matchesSearchText(
              [group.name, group.description, group.purpose],
              searchFilters.keyword,
            ),
          )
        : [],
    [hasActiveSearch, searchFilters.keyword, userSearchGroups],
  );
  const displayedOrchidGroups = selectedSearchGroup
    ? selectedSearchGroup.members
    : hasActiveSearch
      ? searchScope === "CURRENT_LIST"
        ? currentListSearchResults
        : searchResults
      : sortedOrchidGroups;
  const displayedOrchidGroupIds = displayedOrchidGroups
    .map((orchidGroup) => orchidGroup.id)
    .join(",");
  useEffect(() => {
    if (selectedOrchidGroup == null) return;
    const item = orchidGroupListRef.current?.querySelector<HTMLElement>(
      `[data-orchid-group-id="${selectedOrchidGroup.id}"]`,
    );
    item?.scrollIntoView({ block: "nearest" });
  }, [displayedOrchidGroupIds, selectedOrchidGroup]);
  const displayedResultCount = displayedOrchidGroups.length;
  const screenSearchResultCount = currentListSearchResults.length;
  const farmSearchResultCount = searchResults.length;
  const displayingFarmResults =
    selectedSearchGroup != null || searchScope === "FARM";
  const firstVisibleBed = house.physicalBeds[0];
  const lastVisibleBed = house.physicalBeds.at(-1);
  const visibleRangeLabel =
    firstVisibleBed && lastVisibleBed
      ? firstVisibleBed.houseId === lastVisibleBed.houseId
        ? `${firstVisibleBed.houseNumber}동`
        : `${firstVisibleBed.houseNumber}동 ${firstVisibleBed.number}다이 ~ ${lastVisibleBed.houseNumber}동 ${lastVisibleBed.number}다이`
      : "현재 화면";
  const listTargetLabel = listZone
    ? "이 구역"
    : listPhysicalBed
      ? "이 다이"
      : selectedHouse
        ? visibleRangeLabel
        : "선택 대상";
  const hasListTarget = Boolean(listZone || listPhysicalBed || selectedHouse);
  const hideList = mutationMode === "CREATE" || mutationMode === "EDIT";

  async function selectDerivedSearchGroup(group: DerivedOrchidGroup) {
    const key = `DERIVED:${group.groupKey}`;
    if (searchGroupLoadingKey) return;
    setSearchGroupLoadingKey(key);
    setSearchGroupError(null);
    try {
      const members = await getDerivedOrchidGroupMembers(group.groupKey);
      setSelectedSearchGroup({
        key,
        label: formatDerivedSearchGroupLabel(group),
        members,
        type: "DERIVED",
      });
      onSearchGroupSelectionChange(members.map((member) => member.id));
      if (members[0]) {
        onSelectSearchResult(members[0]);
      }
    } catch (error) {
      setSearchGroupError(toSearchGroupMessage(error));
    } finally {
      setSearchGroupLoadingKey(null);
    }
  }

  async function selectUserSearchGroup(group: OrchidGroupCollection) {
    const key = `COLLECTION:${group.id}`;
    if (searchGroupLoadingKey) return;
    setSearchGroupLoadingKey(key);
    setSearchGroupError(null);
    try {
      const farmOrchidGroups =
        allFarmOrchidGroups ??
        (await searchOrchidGroups({ keyword: "", status: "" }));
      if (!allFarmOrchidGroups) {
        setAllFarmOrchidGroups(farmOrchidGroups);
      }
      const memberIds = new Set(
        group.members.map((member) => member.orchidGroupId),
      );
      const members = farmOrchidGroups.filter((orchidGroup) =>
        memberIds.has(orchidGroup.id),
      );
      setSelectedSearchGroup({
        key,
        label: group.name,
        members,
        type: "COLLECTION",
      });
      onSearchGroupSelectionChange(members.map((member) => member.id));
      if (members[0]) {
        onSelectSearchResult(members[0]);
      }
    } catch (error) {
      setSearchGroupError(toSearchGroupMessage(error));
    } finally {
      setSearchGroupLoadingKey(null);
    }
  }

  return (
    <aside className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
      {selectedOrchidGroupOutsideViewport ? (
        <p className="rounded-md border border-[#f0d58a] bg-[#fff9e8] px-3 py-2 text-xs font-semibold text-[#7a5b08]">
          선택한 난 묶음은 현재 화면 밖에 있습니다.
        </p>
      ) : null}

      {!hideList ? (
        <section className="flex min-h-0 flex-1 flex-col gap-2 rounded-md border border-[#d7ddd4] bg-white p-3 shadow-sm">
          <div className="flex shrink-0 items-center justify-between gap-3">
            <p className="text-sm font-semibold text-foreground">
              {hasActiveSearch
                ? selectedSearchGroup
                  ? `${
                      selectedSearchGroup.type === "DERIVED"
                        ? "자동 그룹"
                        : "사용자 그룹"
                    } · ${selectedSearchGroup.label} (${displayedResultCount}개)`
                  : searchScope === "CURRENT_LIST"
                    ? `현재 보이는 화면 목록에서 검색 결과 (${displayedResultCount}개)`
                    : `농장 전체에서 검색 결과 (${displayedResultCount}개)`
                : `${
                    selectedHouse
                      ? `${visibleRangeLabel} 난 묶음 목록`
                      : "난 묶음 목록"
                  } (${displayedResultCount}개)`}
            </p>
            <button
              aria-pressed={multiSelectEnabled}
              className={`flex h-4 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-bold transition ${
                multiSelectEnabled
                  ? "border-primary bg-secondary text-[#176b37]"
                  : "border-border bg-white text-[#526057] hover:border-primary hover:text-[#176b37]"
              }`}
              onClick={onToggleMultiSelect}
              type="button"
            >
              <ListChecks aria-hidden className="h-4 w-4" strokeWidth={1.8} />
              {multiSelectEnabled ? "다중 선택 중" : "다중 선택"}
            </button>
          </div>
          <div className="flex shrink-0 gap-1.5">
            <label className="relative min-w-0 flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#77857c]"
                strokeWidth={1.8}
              />
              <input
                className="h-9 w-full rounded-md border border-border bg-white pr-3 pl-9 text-sm text-foreground outline-none placeholder:text-[#98a29a] focus:border-primary"
                placeholder="난 묶음 검색"
                type="search"
                value={searchFilters.keyword}
                onChange={(event) => {
                  setSelectedSearchGroup(null);
                  onSearchGroupSelectionChange(null);
                  onUpdateSearchFilter("keyword", event.target.value);
                }}
              />
            </label>
            {hasActiveSearch
              ? (
                  [
                    ["CURRENT_LIST", "화면", screenSearchResultCount],
                    ["FARM", "전체", farmSearchResultCount],
                  ] as const
                ).map(([scope, label, count]) => (
                  <button
                    className={`h-9 shrink-0 rounded-md border px-2.5 text-xs font-bold transition ${
                      !selectedSearchGroup && searchScope === scope
                        ? "border-primary bg-secondary text-[#176b37]"
                        : "border-border bg-white text-neutral hover:bg-muted"
                    }`}
                    key={scope}
                    onClick={() => {
                      setSelectedSearchGroup(null);
                      onSearchGroupSelectionChange(null);
                      setSearchScope(scope);
                    }}
                    type="button"
                  >
                    {label} {count}
                  </button>
                ))
              : null}
          </div>
          {hasActiveSearch &&
          (searchGroupsLoading ||
            relatedDerivedGroups.length > 0 ||
            relatedUserGroups.length > 0) ? (
            <div
              className="flex shrink-0 gap-2 overflow-x-auto pb-1"
              onWheel={handleHorizontalWheel}
            >
              {searchGroupsLoading ? (
                <div className="flex h-[82px] min-w-28 items-center justify-center rounded-md border border-border bg-white">
                  <LoaderCircle className="h-4 w-4 animate-spin text-primary" />
                </div>
              ) : null}
              {relatedDerivedGroups.map((group) => {
                const key = `DERIVED:${group.groupKey}`;
                return (
                  <button
                    className={`min-w-40 rounded-md border px-3 py-2 text-left transition ${
                      selectedSearchGroup?.key === key
                        ? "border-[#246df2] bg-[#f4f8ff]"
                        : "border-border bg-white hover:border-primary"
                    }`}
                    disabled={searchGroupLoadingKey !== null}
                    key={key}
                    onClick={() => void selectDerivedSearchGroup(group)}
                    type="button"
                  >
                    <span className="block text-[10px] font-bold text-primary">
                      자동 그룹
                    </span>
                    <span className="mt-1 block truncate text-xs font-bold text-[#26352b]">
                      {formatDerivedSearchGroupLabel(group)}
                    </span>
                    <span className="mt-1 block text-[11px] text-muted-foreground">
                      {searchGroupLoadingKey === key ? (
                        <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        `${group.orchidGroupCount}묶음 ${group.totalQuantity}분`
                      )}
                    </span>
                  </button>
                );
              })}
              {relatedUserGroups.map((group) => {
                const key = `COLLECTION:${group.id}`;
                return (
                  <button
                    className={`min-w-40 rounded-md border px-3 py-2 text-left transition ${
                      selectedSearchGroup?.key === key
                        ? "border-[#246df2] bg-[#f4f8ff]"
                        : "border-border bg-white hover:border-primary"
                    }`}
                    disabled={searchGroupLoadingKey !== null}
                    key={key}
                    onClick={() => void selectUserSearchGroup(group)}
                    type="button"
                  >
                    <span className="block text-[10px] font-bold text-[#6b72c8]">
                      사용자 그룹
                    </span>
                    <span className="mt-1 block truncate text-xs font-bold text-[#26352b]">
                      {group.name}
                    </span>
                    <span className="mt-1 block text-[11px] text-muted-foreground">
                      {searchGroupLoadingKey === key ? (
                        <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        `${group.orchidGroupCount}묶음 ${group.totalQuantity}분`
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}
          {hasActiveSearch && searchGroupError ? (
            <p className="mt-1.5 shrink-0 text-[11px] text-[#9b341e]">
              {searchGroupError}
            </p>
          ) : null}
          {copiedOrchidGroup ? (
            <CopiedOrchidGroupPanel
              copiedOrchidGroup={copiedOrchidGroup}
              resolvedZone={resolvedZone}
              onClear={onClearCopiedOrchidGroup}
              onPaste={onOpenPaste}
            />
          ) : null}

          {hasListTarget ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <OrchidGroupList
                compact={false}
                displayedOrchidGroups={displayedOrchidGroups}
                displayingFarmResults={displayingFarmResults}
                hasActiveSearch={hasActiveSearch}
                listOrchidGroupCount={orchidGroups.length}
                listRef={orchidGroupListRef}
                listTargetLabel={listTargetLabel}
                multiSelectEnabled={multiSelectEnabled}
                searchLoading={searchLoading}
                searchScope={searchScope}
                selectedOrchidGroupId={selectedOrchidGroup?.id ?? null}
                selectedOrchidGroupIds={selectedOrchidGroupIds}
                selectedSearchGroup={selectedSearchGroup != null}
                saving={saving}
                onCopy={onCopyOrchidGroup}
                onDelete={(orchidGroupId) => void onDelete(orchidGroupId)}
                onEdit={onOpenEdit}
                onSelect={onSelectOrchidGroup}
                onSelectSearchResult={onSelectSearchResult}
                onToggleSelected={onSelectOrchidGroup}
              />

              {!multiSelectEnabled ? (
                <div className="mt-3 grid shrink-0 grid-cols-2 gap-2">
                  <ActionButton
                    icon={<Clipboard className="h-4 w-4" />}
                    label="작업 기록 추가"
                    onClick={onOpenWorkRecord}
                    disabled={!selectedOrchidGroup}
                  />
                  <ActionButton
                    icon={<Move className="h-4 w-4" />}
                    label="자리 이동"
                    onClick={onOpenMovementRecord}
                    disabled={!selectedOrchidGroup}
                  />
                  {STOCK_COUNT_ENABLED ? (
                    <div className="col-span-2">
                      <ActionButton
                        icon={<RefreshCcw className="h-4 w-4" />}
                        label="실사 수량 조정"
                        onClick={onOpenReconciliation}
                        disabled={!selectedOrchidGroup}
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="mt-3 shrink-0">
              <p className="text-sm text-[#5c6a60]">
                동, 다이, 구역을 선택하면 해당 범위의 난 묶음 목록을 볼 수
                있습니다.
              </p>
            </div>
          )}
          {errorMessage ? (
            <p className="mt-3 shrink-0 rounded-md border border-[#f1b0a0] bg-destructive-soft p-2 text-xs text-[#9b341e]">
              {errorMessage}
            </p>
          ) : null}
        </section>
      ) : null}

      {mutationMode === "CREATE" || mutationMode === "EDIT" ? (
        <OrchidGroupMutationPanel
          house={house}
          mode={mutationMode}
          mapCellRangePick={mapCellRangePick}
          pasteSourceOrchidGroup={pasteSourceOrchidGroup}
          resolvedZone={resolvedZone}
          saving={saving}
          selectedOrchidGroup={selectedOrchidGroup}
          onCancel={onCancelMutation}
          onCreate={onCreate}
          onEdit={onEdit}
          onStartMapCellRangePick={onStartMapCellRangePick}
          onSyncMapCellRangePick={onSyncMapCellRangePick}
        />
      ) : null}
    </aside>
  );
}
