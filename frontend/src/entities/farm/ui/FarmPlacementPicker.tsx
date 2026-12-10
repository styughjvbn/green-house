"use client";

import type { BedZone, House, PhysicalBed } from "@/entities/farm/types";
import type {
  FarmPlacementReference,
  FarmPlacementSelection,
} from "@/entities/farm/model/placement";
import { useFarmBedViewportCache } from "@/entities/farm/model/useFarmBedViewportCache";
import { MapPin, X } from "lucide-react";
import { useMemo, useState } from "react";
import { FormField } from "@/shared/ui/FormField";
import { Input } from "@/shared/ui/primitives/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/shared/ui/primitives/dialog";
import { Button } from "@/shared/ui/primitives/button";
import {
  FarmPlacementBedCarousel,
  buildCellSet,
  buildOccupiedCells,
} from "./FarmPlacementBedCarousel";

type ResolvedZone = {
  house: House;
  bed: PhysicalBed;
  zone: BedZone;
};

export function FarmPlacementField({
  buttonPlaceholder = "칸 선택",
  dialogDescription = "구역을 고른 뒤 차지할 시작 칸과 끝 칸을 지정하세요.",
  dialogTitle = "배치 칸 선택",
  excludeOrchidGroupId = null,
  excludeOrchidGroupIds = [],
  fieldLabel = "배치 칸",
  hiddenOrchidGroupIds = [],
  houses,
  referencePlacements = [],
  submitLabel = "선택 완료",
  value,
  onChange,
}: {
  buttonPlaceholder?: string;
  dialogDescription?: string;
  dialogTitle?: string;
  excludeOrchidGroupId?: number | null;
  excludeOrchidGroupIds?: number[];
  fieldLabel?: string;
  hiddenOrchidGroupIds?: number[];
  houses: House[];
  referencePlacements?: FarmPlacementReference[];
  submitLabel?: string;
  value: FarmPlacementSelection | null;
  onChange: (value: FarmPlacementSelection) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <label className="space-y-1 text-xs font-semibold text-[#425047]">
        <span>{fieldLabel}</span>
        <button
          className="flex h-10 w-full items-center justify-between gap-2 rounded-md border border-[#d7ddd8] bg-white px-3 text-left text-sm font-semibold text-foreground transition outline-none hover:border-primary focus:border-primary focus:ring-1 focus:ring-primary"
          type="button"
          onClick={() => setOpen(true)}
        >
          <span className={value ? "" : "text-[#7d887f]"}>
            {value?.label ?? buttonPlaceholder}
          </span>
          <MapPin className="h-4 w-4 shrink-0 text-primary" />
        </button>
      </label>

      {open ? (
        <FarmPlacementPickerDialog
          dialogDescription={dialogDescription}
          dialogTitle={dialogTitle}
          excludeOrchidGroupId={excludeOrchidGroupId}
          excludeOrchidGroupIds={excludeOrchidGroupIds}
          hiddenOrchidGroupIds={hiddenOrchidGroupIds}
          houses={houses}
          initialValue={value}
          referencePlacements={referencePlacements}
          submitLabel={submitLabel}
          onClose={() => setOpen(false)}
          onSelect={(nextValue) => {
            onChange(nextValue);
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

export function FarmPlacementPickerDialog({
  dialogDescription = "구역을 고른 뒤 차지할 시작 칸과 끝 칸을 지정하세요.",
  dialogTitle = "배치 칸 선택",
  excludeOrchidGroupId = null,
  excludeOrchidGroupIds = [],
  hiddenOrchidGroupIds = [],
  houses,
  initialValue,
  referencePlacements = [],
  submitDisabled = false,
  submitLabel = "선택 완료",
  onClose,
  onSelect,
}: {
  dialogDescription?: string;
  dialogTitle?: string;
  excludeOrchidGroupId?: number | null;
  excludeOrchidGroupIds?: number[];
  hiddenOrchidGroupIds?: number[];
  houses: House[];
  initialValue: FarmPlacementSelection | null;
  referencePlacements?: FarmPlacementReference[];
  submitDisabled?: boolean;
  submitLabel?: string;
  onClose: () => void;
  onSelect: (value: FarmPlacementSelection) => void;
}) {
  const zones = useMemo(() => flattenResolvedZones(houses), [houses]);
  const fallbackZoneId = zones[0]?.zone.id ?? 0;
  const [bedZoneId, setBedZoneId] = useState(
    initialValue?.bedZoneId ?? fallbackZoneId,
  );
  const selected = zones.find((item) => item.zone.id === bedZoneId) ?? zones[0];
  const maxCell = Math.max(
    1,
    Math.floor(selected?.bed.positionUnitCount ?? 28),
  );
  const [startCell, setStartCell] = useState(initialValue?.startCell ?? 1);
  const [endCell, setEndCell] = useState(initialValue?.endCell ?? 1);

  const normalizedStart = clamp(Math.min(startCell, endCell), 1, maxCell);
  const normalizedEnd = clamp(Math.max(startCell, endCell), 1, maxCell);
  const selectedCells = buildCellSet(normalizedStart, normalizedEnd);
  const referenceOrchidGroupIds = useMemo(
    () =>
      new Set([
        ...excludeOrchidGroupIds,
        ...(excludeOrchidGroupId == null ? [] : [excludeOrchidGroupId]),
      ]),
    [excludeOrchidGroupId, excludeOrchidGroupIds],
  );
  const occupancyExcludedOrchidGroupIds = useMemo(
    () => new Set([...referenceOrchidGroupIds, ...hiddenOrchidGroupIds]),
    [hiddenOrchidGroupIds, referenceOrchidGroupIds],
  );
  const occupiedCells = useMemo(
    () =>
      buildOccupiedCells(
        selected?.zone.orchidGroups ?? [],
        occupancyExcludedOrchidGroupIds,
        referencePlacements,
        selected?.zone.id ?? null,
      ),
    [occupancyExcludedOrchidGroupIds, referencePlacements, selected],
  );
  const hasOverlap = [...selectedCells].some((cell) => occupiedCells.has(cell));
  const selectedLabel = selected
    ? formatSelectionLabel(selected, normalizedStart, normalizedEnd)
    : "";
  const { bedOrder, bedsById, loadAround } = useFarmBedViewportCache(
    selected?.bed.id ?? houses[0]?.physicalBeds[0]?.id ?? null,
  );

  function updateSpan(nextSpan: number) {
    const span = clamp(nextSpan, 1, maxCell);
    setEndCell(clamp(normalizedStart + span - 1, 1, maxCell));
  }

  function selectCell(zoneId: number, cell: number) {
    if (zoneId !== bedZoneId) {
      setBedZoneId(zoneId);
      setStartCell(cell);
      setEndCell(cell);
      return;
    }
    if (startCell !== endCell) {
      setStartCell(cell);
      setEndCell(cell);
      return;
    }
    if (cell === startCell) {
      return;
    }
    setStartCell(Math.min(startCell, cell));
    setEndCell(Math.max(startCell, cell));
  }

  return (
    <Dialog
      open={true}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="z-[1301] flex max-h-[90vh] max-w-7xl flex-col overflow-hidden rounded-md bg-white shadow-xl"
        overlayClassName="z-[1300] bg-black/35"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">{dialogTitle}</DialogTitle>
        <header className="flex items-center justify-between border-b border-border px-4 py-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-foreground">
              {dialogTitle}
            </h2>
            <p className="text-xs text-muted-foreground">{dialogDescription}</p>
          </div>
          <Button
            variant="outline"
            size="icon-sm"
            type="button"
            onClick={onClose}
            aria-label="닫기"
          >
            <X className="h-4 w-4" />
          </Button>
        </header>

        <div className="grid min-h-0 flex-1 lg:grid-cols-[220px_minmax(0,1fr)]">
          <aside className="space-y-4 border-b border-border bg-muted p-4 lg:border-r lg:border-b-0">
            <div className="grid grid-cols-3 gap-2">
              <NumberField
                label="시작 칸"
                max={maxCell}
                min={1}
                value={normalizedStart}
                onChange={setStartCell}
              />
              <NumberField
                label="끝 칸"
                max={maxCell}
                min={1}
                value={normalizedEnd}
                onChange={setEndCell}
              />
              <NumberField
                label="칸수"
                max={maxCell}
                min={1}
                value={normalizedEnd - normalizedStart + 1}
                onChange={updateSpan}
              />
            </div>

            <div className="rounded-md border border-border bg-white p-3 text-xs text-[#425047]">
              <p className="font-bold">
                {selectedLabel || "선택 가능한 구역 없음"}
              </p>
              <p className="mt-1 text-muted-foreground">
                초록색은 선택 범위, 노란색은 원본 난 묶음 위치, 흰색은 빈 칸,
                회색은 이미 사용 중인 칸입니다.
              </p>
              {hasOverlap ? (
                <p className="mt-2 font-bold text-[#b42318]">
                  선택 범위가 기존 난 묶음과 겹칩니다.
                </p>
              ) : null}
            </div>
          </aside>

          <div className="min-h-0 overflow-y-auto p-4">
            {houses.length > 0 ? (
              <FarmPlacementBedCarousel
                excludeOrchidGroupId={excludeOrchidGroupId}
                excludeOrchidGroupIds={excludeOrchidGroupIds}
                hiddenOrchidGroupIds={hiddenOrchidGroupIds}
                bedOrder={bedOrder}
                bedsById={bedsById}
                referencePlacements={referencePlacements}
                selectedBedZoneId={selected?.zone.id ?? null}
                selectedCells={selectedCells}
                onViewportIndexChange={loadAround}
                onSelectCell={selectCell}
              />
            ) : (
              <div className="rounded-md border border-dashed border-[#d7ddd4] p-8 text-center text-sm text-muted-foreground">
                선택 가능한 배치 구역이 없습니다.
              </div>
            )}
          </div>
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
          <Button variant="outline" type="button" onClick={onClose}>
            취소
          </Button>
          <Button
            disabled={!selected || hasOverlap || submitDisabled}
            type="button"
            onClick={() => {
              if (!selected || hasOverlap || submitDisabled) return;
              onSelect({
                bedZoneId: selected.zone.id,
                startCell: normalizedStart,
                endCell: normalizedEnd,
                startPosition: normalizedStart - 1,
                endPosition: normalizedEnd,
                label: selectedLabel,
              });
            }}
          >
            {submitLabel}
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

function NumberField({
  label,
  max,
  min,
  value,
  onChange,
}: {
  label: string;
  max: number;
  min: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <FormField label={label}>
      <Input
        max={max}
        min={min}
        type="number"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </FormField>
  );
}

function flattenResolvedZones(houses: House[]): ResolvedZone[] {
  return houses.flatMap((house) =>
    house.physicalBeds.flatMap((bed) =>
      bed.bedZones.map((zone) => ({
        house,
        bed,
        zone,
      })),
    ),
  );
}

function formatSelectionLabel(
  selected: ResolvedZone,
  startCell: number,
  endCell: number,
) {
  return `${selected.house.number}동 ${selected.bed.number}다이 ${selected.zone.name} ${startCell}-${endCell}칸`;
}

function clamp(value: number, min: number, max: number) {
  if (Number.isNaN(value)) return min;
  return Math.min(Math.max(value, min), max);
}
