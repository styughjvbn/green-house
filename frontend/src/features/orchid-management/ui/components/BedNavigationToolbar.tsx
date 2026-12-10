"use client";

import {
  ChevronLeft,
  ChevronRight,
  Palette,
  Plus,
  Rows3,
  Ruler,
} from "lucide-react";
import type {
  OrchidManagementBedOrderItem,
  VisibleBedCount,
} from "@/entities/farm/types";
import VisibleBedCountSelector from "./VisibleBedCountSelector";

export default function BedNavigationToolbar({
  houses,
  startHouseId,
  visibleBedCount,
  hasPreviousHouse,
  hasNextHouse,
  distinguishVarietyColors,
  actualPlacement,
  createActive,
  showScale,
  onPrevious,
  onNext,
  onGoToHouse,
  onVisibleBedCountChange,
  onToggleVarietyColors,
  onToggleActualPlacement,
  onOpenCreate,
  onToggleScale,
}: {
  houses: OrchidManagementBedOrderItem[];
  startHouseId: number | null;
  visibleBedCount: VisibleBedCount;
  hasPreviousHouse: boolean;
  hasNextHouse: boolean;
  distinguishVarietyColors: boolean;
  actualPlacement: boolean;
  createActive: boolean;
  showScale: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onGoToHouse: (houseId: number) => void;
  onVisibleBedCountChange: (count: VisibleBedCount) => void;
  onToggleVarietyColors: () => void;
  onToggleActualPlacement: () => void;
  onOpenCreate: () => void;
  onToggleScale: () => void;
}) {
  return (
    <section className="flex flex-wrap items-center gap-2 rounded-md border border-[#e2e7df] bg-white px-3 py-2 shadow-sm">
      <button
        aria-label="이전 동"
        className="flex h-8 w-8 items-center justify-center rounded-md border border-border disabled:cursor-not-allowed disabled:opacity-40"
        disabled={!hasPreviousHouse}
        type="button"
        onClick={onPrevious}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <select
        aria-label="동 이동"
        className="h-8 rounded-md border border-border bg-white px-3 text-sm font-semibold text-foreground"
        value={startHouseId ?? ""}
        onChange={(event) => onGoToHouse(Number(event.target.value))}
      >
        {uniqueHouses(houses).map((house) => (
          <option key={house.houseId} value={house.houseId}>
            {house.houseNumber}동
          </option>
        ))}
      </select>
      <button
        aria-label="다음 동"
        className="flex h-8 w-8 items-center justify-center rounded-md border border-border disabled:cursor-not-allowed disabled:opacity-40"
        disabled={!hasNextHouse}
        type="button"
        onClick={onNext}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
      <VisibleBedCountSelector
        value={visibleBedCount}
        onChange={onVisibleBedCountChange}
      />

      <button
        className={`inline-flex h-8 items-center gap-2 rounded-md border border-border px-3 text-sm font-semibold ${
          createActive
            ? "bg-primary text-white"
            : "bg-white text-foreground-subtle"
        }`}
        onClick={onOpenCreate}
        type="button"
      >
        <Plus className="h-4 w-4" />난 묶음 추가
      </button>
      <div className="min-w-2 flex-1" />
      <button
        aria-pressed={distinguishVarietyColors}
        className={`inline-flex h-8 items-center gap-2 rounded-md border border-border px-3 text-sm font-semibold ${
          distinguishVarietyColors
            ? "bg-[#2f7f77] text-white"
            : "bg-white text-foreground-subtle"
        }`}
        onClick={onToggleVarietyColors}
        type="button"
      >
        <Palette className="h-4 w-4" />
        색상 구별
      </button>
      <button
        aria-pressed={actualPlacement}
        className={`inline-flex h-8 items-center gap-2 rounded-md border border-border px-3 text-sm font-semibold ${
          actualPlacement
            ? "bg-primary text-white"
            : "bg-white text-foreground-subtle"
        }`}
        onClick={onToggleActualPlacement}
        type="button"
      >
        <Rows3 className="h-4 w-4" />
        실제 배치
      </button>
      <button
        aria-pressed={showScale}
        className={`inline-flex h-8 items-center gap-2 rounded-md border border-border px-3 text-sm font-semibold ${
          showScale
            ? "bg-primary text-white"
            : "bg-white text-foreground-subtle"
        }`}
        onClick={onToggleScale}
        type="button"
      >
        <Ruler className="h-4 w-4" />
        눈금
      </button>
    </section>
  );
}

function uniqueHouses(houses: OrchidManagementBedOrderItem[]) {
  return houses.filter(
    (house, index) =>
      index === 0 || houses[index - 1]?.houseId !== house.houseId,
  );
}
