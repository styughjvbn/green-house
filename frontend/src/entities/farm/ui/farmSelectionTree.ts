import type { BedZoneSide, House, OrchidGroup } from "@/entities/farm/types";

export type ZoneNode = {
  id: number;
  name: string;
  side: BedZoneSide;
  groups: OrchidGroup[];
};

export type BedNode = {
  id: number;
  number: number;
  positionUnitCount: number | null;
  groups: OrchidGroup[];
  zones: ZoneNode[];
};

type HouseNode = {
  id: number;
  number: number;
  groups: OrchidGroup[];
  beds: BedNode[];
};

export function selectionState(
  groups: OrchidGroup[],
  selectedIds: Set<number>,
) {
  return selectionStateByIds(
    groups.map((group) => group.id),
    selectedIds,
  );
}

export function countSelectedGroups(
  groups: OrchidGroup[],
  selectedIds: Set<number>,
) {
  return groups.reduce(
    (count, group) => count + Number(selectedIds.has(group.id)),
    0,
  );
}

export function selectionStateByIds(
  targetIds: number[],
  selectedIds: Set<number>,
) {
  const selectedCount = targetIds.reduce(
    (count, id) => count + Number(selectedIds.has(id)),
    0,
  );
  return {
    checked: targetIds.length > 0 && selectedCount === targetIds.length,
    indeterminate: selectedCount > 0 && selectedCount < targetIds.length,
  };
}

export function buildTargetTree(
  groups: OrchidGroup[],
  houses: House[],
): HouseNode[] {
  const groupsByZone = new Map<number, OrchidGroup[]>();
  groups.forEach((group) => {
    const zoneGroups = groupsByZone.get(group.bedZoneId) ?? [];
    zoneGroups.push(group);
    groupsByZone.set(group.bedZoneId, zoneGroups);
  });

  return houses
    .map((house) => {
      const beds = house.physicalBeds
        .map((bed) => {
          const zones = bed.bedZones
            .filter((zone) => zone.active)
            .map((zone) => ({
              id: zone.id,
              name: zone.name,
              side: zone.side,
              groups: [...(groupsByZone.get(zone.id) ?? [])].sort(
                compareGroups,
              ),
            }))
            .sort(compareZones);
          return {
            id: bed.id,
            number: bed.number,
            positionUnitCount: bed.positionUnitCount,
            groups: zones.flatMap((zone) => zone.groups),
            zones,
          };
        })
        .filter((bed) => bed.zones.length > 0)
        .sort((left, right) => left.number - right.number);
      return {
        id: house.id,
        number: house.number,
        groups: beds.flatMap((bed) => bed.groups),
        beds,
      };
    })
    .filter((house) => house.beds.length > 0)
    .sort((a, b) => a.number - b.number);
}

export function farmSelectionBedNode(
  bed: import("@/entities/farm/types").PhysicalBed,
  visibleGroupIds: Set<number>,
  groupsById: Map<number, OrchidGroup>,
): BedNode {
  const zones = bed.bedZones
    .filter((zone) => zone.active)
    .map((zone) => ({
      id: zone.id,
      name: zone.name,
      side: zone.side,
      groups: zone.orchidGroups
        .filter((group) => visibleGroupIds.has(group.id))
        .map((group) => groupsById.get(group.id) ?? group)
        .sort(compareGroups),
    }))
    .sort(compareZones);
  return {
    id: bed.id,
    number: bed.number,
    positionUnitCount: bed.positionUnitCount,
    groups: zones.flatMap((zone) => zone.groups),
    zones,
  };
}

export function filterTargetTree(
  tree: HouseNode[],
  keyword: string,
): HouseNode[] {
  const normalizedKeyword = keyword.trim().toLocaleLowerCase("ko");
  if (!normalizedKeyword) return tree;

  return tree.flatMap((house) => {
    const beds = house.beds.map((bed) => {
      const zones = bed.zones.flatMap((zone) => {
        const matchingGroups = zone.groups.filter((group) =>
          `${group.genus ?? ""} ${group.varietyName} ${group.houseNumber}동 ${group.physicalBedNumber}다이 ${group.bedZoneName}`
            .toLocaleLowerCase("ko")
            .includes(normalizedKeyword),
        );
        return matchingGroups.length > 0
          ? [{ ...zone, groups: matchingGroups }]
          : [];
      });
      return {
        ...bed,
        groups: zones.flatMap((zone) => zone.groups),
        zones,
      };
    });
    return beds.some((bed) => bed.groups.length > 0)
      ? [
          {
            ...house,
            groups: beds.flatMap((bed) => bed.groups),
            beds,
          },
        ]
      : [];
  });
}

function compareGroups(a: OrchidGroup, b: OrchidGroup) {
  return a.sortOrder - b.sortOrder || a.id - b.id;
}

function compareZones(a: ZoneNode, b: ZoneNode) {
  const order: Record<BedZoneSide, number> = {
    LEFT: 0,
    RIGHT: 1,
    CUSTOM: 2,
    HANGING: 3,
  };
  return order[a.side] - order[b.side] || a.name.localeCompare(b.name, "ko");
}
