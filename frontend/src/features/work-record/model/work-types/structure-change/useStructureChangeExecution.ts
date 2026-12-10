"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { OrchidGroup, WorkOperation } from "@/entities/farm/types";
import type { FarmPlacementSelection } from "@/entities/farm/model/placement";
import {
  executeStructureChangeWorkOperation,
  getOrchidGroups,
  type StructureChangeExecutionPayload,
} from "../../../api/workRecordApi";
import { useRuntimeContext } from "@/shared/runtime/RuntimeContext";
import {
  collectPriorResultOrchidGroupIds,
  createExecutionPayload,
  inferPlacement,
  inferReleasedPlacement,
  newResultRow,
  savedResultReferencePlacements,
  type ResultRow,
  type StructureChangeOperation,
  validateExecution,
} from "./structureChangeExecutionModel";
import { useConfirm } from "@/shared/ui/ConfirmDialog";

export function useStructureChangeExecution({
  closeAfterSubmit,
  onClose,
  onRecordDirty,
  onResultRowsChange,
  onSaved,
  onSubmitRecord,
  operation,
  orchidGroups,
  recordMode,
}: {
  closeAfterSubmit: boolean;
  onClose: () => void;
  onRecordDirty?: () => void;
  onResultRowsChange?: (rows: ResultRow[]) => void;
  onSaved?: (operation: WorkOperation) => void;
  onSubmitRecord?: (payload: StructureChangeExecutionPayload) => Promise<void>;
  operation: StructureChangeOperation;
  orchidGroups: OrchidGroup[];
  recordMode: boolean;
}) {
  const confirm = useConfirm();
  const { businessDate } = useRuntimeContext();
  const priorResultOrchidGroupIds = useMemo(
    () => collectPriorResultOrchidGroupIds(operation),
    [operation],
  );
  const [fetchedOrchidGroups, setFetchedOrchidGroups] = useState<OrchidGroup[]>(
    [],
  );
  const orchidGroupsById = useMemo(
    () =>
      new Map(
        [...orchidGroups, ...fetchedOrchidGroups].map((group) => [
          group.id,
          group,
        ]),
      ),
    [fetchedOrchidGroups, orchidGroups],
  );
  const availableSources = useMemo(
    () =>
      operation.targets.flatMap((target) => {
        if (
          target.orchidGroupId == null ||
          target.remainingQuantity < 1 ||
          target.executionStatus === "SKIPPED" ||
          target.executionStatus === "CANCELED"
        ) {
          return [];
        }
        const group = orchidGroupsById.get(target.orchidGroupId);
        if (!group) return [];
        return [
          {
            group,
            target,
            inferredQuantity: Math.min(
              group.quantity,
              target.remainingQuantity,
            ),
          },
        ];
      }),
    [operation.targets, orchidGroupsById],
  );
  const missingPriorResultIdKey = useMemo(
    () =>
      priorResultOrchidGroupIds
        .filter((id) => !orchidGroupsById.has(id))
        .sort((left, right) => left - right)
        .join(","),
    [orchidGroupsById, priorResultOrchidGroupIds],
  );
  const savedResultReferences = useMemo(
    () =>
      savedResultReferencePlacements(
        priorResultOrchidGroupIds.flatMap((id) => {
          const group = orchidGroupsById.get(id);
          return group ? [group] : [];
        }),
      ),
    [orchidGroupsById, priorResultOrchidGroupIds],
  );
  const movement = operation.workTypeCode === "MOVEMENT";
  const [selectedSourceIds, setSelectedSourceIds] = useState<Set<number>>(
    () => new Set(availableSources.map(({ group }) => group.id)),
  );
  const [inputQuantities, setInputQuantities] = useState<
    Record<number, string>
  >(() =>
    Object.fromEntries(
      availableSources.map(({ group, inferredQuantity }) => [
        group.id,
        String(inferredQuantity),
      ]),
    ),
  );
  const [releasedPlacements, setReleasedPlacements] = useState<
    Record<number, FarmPlacementSelection | null>
  >(() =>
    Object.fromEntries(availableSources.map(({ group }) => [group.id, null])),
  );
  const [rows, setRows] = useState<ResultRow[]>(() =>
    availableSources.map(({ group, inferredQuantity }) =>
      resultRowForOperation(group, inferredQuantity, movement),
    ),
  );
  const [completedDate, setCompletedDate] = useState(
    recordMode ? operation.plannedStartDate : businessDate,
  );
  const [worker, setWorker] = useState(operation.worker ?? "");
  const [memo, setMemo] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedSources = availableSources.filter(({ group }) =>
    selectedSourceIds.has(group.id),
  );
  const totalInput = selectedSources.reduce(
    (sum, { group }) => sum + Number(inputQuantities[group.id] || 0),
    0,
  );
  const totalResult = rows.reduce(
    (sum, row) => sum + Number(row.quantity || 0),
    0,
  );
  const commonPotSize =
    new Set(rows.map((row) => row.potSize)).size === 1
      ? (rows[0]?.potSize ?? "")
      : "";
  const commonAgeYear =
    new Set(rows.map((row) => row.ageYear)).size === 1
      ? (rows[0]?.ageYear ?? "")
      : "";
  const onRecordDirtyRef = useRef(onRecordDirty);
  const onResultRowsChangeRef = useRef(onResultRowsChange);

  useEffect(() => {
    onRecordDirtyRef.current = onRecordDirty;
  }, [onRecordDirty]);

  useEffect(() => {
    onResultRowsChangeRef.current = onResultRowsChange;
  }, [onResultRowsChange]);

  useEffect(() => {
    onResultRowsChangeRef.current?.(rows);
  }, [rows]);

  useEffect(() => {
    if (recordMode) {
      onRecordDirtyRef.current?.();
    }
  }, [
    completedDate,
    inputQuantities,
    memo,
    recordMode,
    releasedPlacements,
    rows,
    worker,
  ]);

  useEffect(() => {
    const missingIds = missingPriorResultIdKey
      ? missingPriorResultIdKey.split(",").map(Number)
      : [];
    if (missingIds.length === 0) return;
    let cancelled = false;
    void getOrchidGroups()
      .then((groups) => {
        if (cancelled) return;
        const missingIdSet = new Set(missingIds);
        setFetchedOrchidGroups((current) => {
          const currentIds = new Set(current.map((group) => group.id));
          const additions = groups.filter(
            (group) => missingIdSet.has(group.id) && !currentIds.has(group.id),
          );
          return additions.length === 0 ? current : [...current, ...additions];
        });
      })
      .catch(() => {
        if (!cancelled) {
          setFetchedOrchidGroups((current) => current);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [missingPriorResultIdKey]);

  function toggleSource(group: OrchidGroup) {
    const selected = selectedSourceIds.has(group.id);
    setSelectedSourceIds((current) => {
      const next = new Set(current);
      if (selected) next.delete(group.id);
      else next.add(group.id);
      return next;
    });
    if (selected) {
      setRows((current) =>
        current.flatMap((row) => {
          if (!row.basisOrchidGroupIds.includes(group.id)) return [row];
          const basisOrchidGroupIds = row.basisOrchidGroupIds.filter(
            (id) => id !== group.id,
          );
          return basisOrchidGroupIds.length > 0
            ? [{ ...row, basisOrchidGroupIds }]
            : [];
        }),
      );
    } else {
      const quantity = Number(inputQuantities[group.id] || group.quantity);
      setRows((current) => [
        ...current,
        resultRowForOperation(group, quantity, movement),
      ]);
    }
  }

  function changeInputQuantity(groupId: number, value: string) {
    const source = availableSources.find(
      ({ group }) => group.id === groupId,
    )?.group;
    const released = source
      ? inferReleasedPlacement(source, Number(value))
      : null;
    setInputQuantities((current) => ({ ...current, [groupId]: value }));
    setReleasedPlacements((current) => ({
      ...current,
      [groupId]: released,
    }));
    setRows((current) =>
      current.map((row) =>
        row.autoQuantity &&
        row.basisOrchidGroupIds.length === 1 &&
        row.basisOrchidGroupIds[0] === groupId
          ? {
              ...row,
              quantity: value,
              placement: movement
                ? row.placement
                : Number(value) < (source?.quantity ?? 0)
                  ? released
                  : source
                    ? inferPlacement(source)
                    : row.placement,
            }
          : row,
      ),
    );
  }

  function changeReleasedPlacement(
    groupId: number,
    placement: FarmPlacementSelection,
  ) {
    setReleasedPlacements((current) => ({
      ...current,
      [groupId]: placement,
    }));
    setRows((current) =>
      current.map((row) =>
        row.autoQuantity &&
        row.basisOrchidGroupIds.length === 1 &&
        row.basisOrchidGroupIds[0] === groupId
          ? { ...row, placement, placementConfigured: true }
          : row,
      ),
    );
  }

  function patchRow(key: string, patch: Partial<ResultRow>) {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  function addResult() {
    const donor = [...rows]
      .filter((row) => Number(row.quantity) > 1)
      .sort((left, right) => Number(right.quantity) - Number(left.quantity))[0];
    const sourceId = donor?.basisOrchidGroupIds[0];
    const source =
      availableSources.find(({ group }) => group.id === sourceId)?.group ??
      selectedSources[0]?.group;
    if (!source) return;
    setRows((current) => [
      ...current.map((row) =>
        row.key === donor?.key
          ? { ...row, quantity: String(Number(row.quantity) - 1) }
          : row,
      ),
      {
        ...newResultRow(source, 1),
        placement: null,
        basisOrchidGroupIds: donor?.basisOrchidGroupIds ?? [source.id],
        autoQuantity: false,
      },
    ]);
  }

  function removeResult(removed: ResultRow) {
    setRows((current) => {
      const removedIndex = current.findIndex((row) => row.key === removed.key);
      const next = current.filter((row) => row.key !== removed.key);
      if (next.length === 0) return current;
      const receiverIndex = next.findIndex((row) =>
        row.basisOrchidGroupIds.some((id) =>
          removed.basisOrchidGroupIds.includes(id),
        ),
      );
      const fallbackReceiverIndex = Math.max(
        0,
        Math.min(removedIndex - 1, next.length - 1),
      );
      const targetIndex =
        receiverIndex >= 0 ? receiverIndex : fallbackReceiverIndex;
      next[targetIndex] = {
        ...next[targetIndex],
        basisOrchidGroupIds: [
          ...new Set([
            ...next[targetIndex].basisOrchidGroupIds,
            ...removed.basisOrchidGroupIds,
          ]),
        ],
        quantity: String(
          Number(next[targetIndex].quantity) + Number(removed.quantity),
        ),
        autoQuantity: false,
      };
      return next;
    });
  }

  function setAllPotSizes(potSize: string) {
    setRows((current) => current.map((row) => ({ ...row, potSize })));
  }

  function setAllAgeYears(ageYear: string) {
    setRows((current) => current.map((row) => ({ ...row, ageYear })));
  }

  async function submit() {
    const validation = validateExecution({
      availableSources,
      completedDate,
      inputQuantities,
      recordMode,
      releasedPlacements,
      rows,
      selectedSourceIds,
      selectedSources,
      workTypeCode: operation.workTypeCode,
    });
    if (validation) {
      setError(validation);
      return;
    }
    const discardQuantity = Math.max(0, totalInput - totalResult);
    if (
      movement &&
      !recordMode &&
      discardQuantity > 0 &&
      !(await confirm({
        title: "남은 수량을 폐기할까요?",
        description: movementDiscardConfirmation(discardQuantity),
        confirmLabel: "계속",
      }))
    ) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = createExecutionPayload({
        completedDate,
        inputQuantities,
        memo,
        releasedPlacements,
        rows,
        selectedSources,
        worker,
      });
      if (onSubmitRecord) {
        await onSubmitRecord(payload);
      } else {
        const updated = await executeStructureChangeWorkOperation(
          operation.id,
          payload,
        );
        onSaved?.(updated);
      }
      if (closeAfterSubmit) {
        onClose();
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : `${operation.workType} 작업을 실행하지 못했습니다.`,
      );
    } finally {
      setSaving(false);
    }
  }

  function reportError(cause: unknown, fallback: string) {
    setError(cause instanceof Error ? cause.message : fallback);
  }

  return {
    addResult,
    availableSources,
    changeInputQuantity,
    changeReleasedPlacement,
    commonAgeYear,
    commonPotSize,
    completedDate,
    error,
    inputQuantities,
    memo,
    patchRow,
    releasedPlacements,
    removeResult,
    reportError,
    rows,
    savedResultReferences,
    saving,
    selectedSourceIds,
    selectedSources,
    setAllAgeYears,
    setAllPotSizes,
    setCompletedDate,
    setMemo,
    setWorker,
    submit,
    today: businessDate,
    toggleSource,
    totalInput,
    totalResult,
    worker,
  };
}

function resultRowForOperation(
  group: OrchidGroup,
  quantity: number,
  movement: boolean,
) {
  const row = newResultRow(group, quantity);
  return movement ? { ...row, placement: null } : row;
}

export function movementDiscardConfirmation(discardQuantity: number) {
  return `상태가 좋은 난을 먼저 이동하고, 원래 자리에 남은 ${discardQuantity.toLocaleString()}분을 폐기합니다.\n이동과 폐기는 별도 작업 이력으로 함께 저장됩니다. 계속할까요?`;
}
