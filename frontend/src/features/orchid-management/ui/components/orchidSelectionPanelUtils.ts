import { type WheelEvent } from "react";
import type { BedZone, House, OrchidGroup } from "@/entities/farm/types";
import { formatPotSize } from "@/entities/farm/potSizes";
import type {
  DerivedOrchidGroup,
  OrchidManagementSearchState,
} from "../../model/types";

export function matchesCurrentListSearch(
  orchidGroup: OrchidGroup,
  filters: OrchidManagementSearchState,
) {
  const normalizedKeyword = filters.keyword.trim().toLocaleLowerCase("ko");
  const matchesStatus =
    !filters.status || orchidGroup.status === filters.status;
  if (!normalizedKeyword) return matchesStatus;

  return (
    matchesStatus &&
    [orchidGroup.varietyName, orchidGroup.genus, orchidGroup.memo].some(
      (value) => value?.toLocaleLowerCase("ko").includes(normalizedKeyword),
    )
  );
}

export function handleHorizontalWheel(event: WheelEvent<HTMLDivElement>) {
  const container = event.currentTarget;
  const horizontalDelta =
    Math.abs(event.deltaX) > Math.abs(event.deltaY)
      ? event.deltaX
      : event.deltaY;
  const canScroll =
    horizontalDelta > 0
      ? container.scrollLeft + container.clientWidth < container.scrollWidth
      : container.scrollLeft > 0;

  if (!canScroll) return;

  event.preventDefault();
  container.scrollLeft += horizontalDelta;
}

export function matchesSearchText(
  values: Array<string | null | undefined>,
  keyword: string,
) {
  const normalizedKeyword = keyword.trim().toLocaleLowerCase("ko");
  return values.some((value) =>
    value?.toLocaleLowerCase("ko").includes(normalizedKeyword),
  );
}

export function formatDerivedSearchGroupLabel(group: DerivedOrchidGroup) {
  return [
    group.varietyName,
    group.ageYear == null ? "년생 미지정" : `${group.ageYear}년생`,
    formatPotSize(group.potSizeCode, group.potSize),
  ].join(" ");
}

export function toSearchGroupMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "관련 그룹을 불러오지 못했습니다.";
}

export function sortOrchidGroupsByMapOrder(
  orchidGroups: OrchidGroup[],
  house: House,
) {
  const zoneOrder = new Map<
    number,
    {
      bedDisplayOrder: number;
      bedNumber: number;
      zoneSideOrder: number;
      zoneSortOrder: number;
    }
  >();

  house.physicalBeds.forEach((bed) => {
    bed.bedZones.forEach((zone) => {
      zoneOrder.set(zone.id, {
        bedDisplayOrder: bed.displayOrder,
        bedNumber: bed.number,
        zoneSideOrder: sideOrder(zone.side),
        zoneSortOrder: zone.sortOrder,
      });
    });
  });

  return [...orchidGroups].sort((a, b) => {
    const aOrder = zoneOrder.get(a.bedZoneId);
    const bOrder = zoneOrder.get(b.bedZoneId);
    const bedCompare =
      compareNumber(aOrder?.bedDisplayOrder, bOrder?.bedDisplayOrder) ||
      compareNumber(aOrder?.bedNumber, bOrder?.bedNumber) ||
      a.physicalBedNumber - b.physicalBedNumber;
    if (bedCompare !== 0) return bedCompare;

    const zoneCompare =
      compareNumber(aOrder?.zoneSideOrder, bOrder?.zoneSideOrder) ||
      compareNumber(aOrder?.zoneSortOrder, bOrder?.zoneSortOrder) ||
      a.bedZoneName.localeCompare(b.bedZoneName, "ko");
    if (zoneCompare !== 0) return zoneCompare;

    const positionCompare =
      topCell(b) - topCell(a) || bottomCell(b) - bottomCell(a);
    if (positionCompare !== 0) return positionCompare;

    return a.sortOrder - b.sortOrder || a.id - b.id;
  });
}

function sideOrder(side: BedZone["side"]) {
  if (side === "LEFT") return 0;
  if (side === "RIGHT") return 1;
  if (side === "CUSTOM") return 2;
  return 3;
}

function topCell(orchidGroup: OrchidGroup) {
  return Math.ceil(orchidGroup.endPosition ?? orchidGroup.startPosition ?? 0);
}

function bottomCell(orchidGroup: OrchidGroup) {
  return Math.floor(orchidGroup.startPosition ?? orchidGroup.endPosition ?? 0);
}

function compareNumber(a: number | undefined, b: number | undefined) {
  return (a ?? Number.MAX_SAFE_INTEGER) - (b ?? Number.MAX_SAFE_INTEGER);
}
