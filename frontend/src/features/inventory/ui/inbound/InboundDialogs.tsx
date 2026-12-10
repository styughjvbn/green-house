"use client";

import type { House } from "@/entities/farm/types";
import { PottingExecutionForm } from "@/entities/farm/ui/PottingExecutionForm";
import { createUuid } from "@/shared/lib/id";
import type { CSSObjectWithLabel, SingleValue } from "react-select";
import Select from "react-select";
import { useRef, useState } from "react";
import { useRuntimeContext } from "@/shared/runtime/RuntimeContext";
import type {
  InboundPottingPayload,
  InboundRecord,
  InboundRecordPayload,
  InboundType,
  Variety,
} from "../../model/types";
import { INBOUND_TYPE_LABELS, toNumber } from "../../lib/inboundUi";

import { PotSizeInput } from "../common/PotSizeInput";
import { VarietyCreatableFields } from "../common/VarietyCreatableFields";
import {
  InboundPlacementField,
  type InboundPlacementSelection,
} from "./InboundPlacementPicker";
import { InboundPlacementTypeField } from "./InboundPlacementTypeField";
import { Input } from "@/shared/ui/primitives/input";
import { NativeSelect } from "@/shared/ui/primitives/native-select";
import { Textarea } from "@/shared/ui/primitives/textarea";
import { InventoryDialogShell } from "../common/InventoryDialogShell";
import { FormField } from "@/shared/ui/FormField";

export function InboundCreateDialog({
  open,
  varieties,
  houses,
  onClose,
  onSubmit,
}: {
  open: boolean;
  varieties: Variety[];
  houses: House[];
  onClose: () => void;
  onSubmit: (payload: InboundRecordPayload) => Promise<void>;
}) {
  const { businessDate } = useRuntimeContext();
  const [inboundType, setInboundType] = useState<InboundType>("FLASK_SEEDLING");
  const [inboundDate, setInboundDate] = useState(businessDate);
  const [varietyMode, setVarietyMode] = useState<"existing" | "new">(
    "existing",
  );
  const [varietyId, setVarietyId] = useState(varieties[0]?.id ?? 0);
  const [newGenus, setNewGenus] = useState("");
  const [newName, setNewName] = useState("");
  const [newPotSize, setNewPotSize] = useState("");
  const [estimatedQuantity, setEstimatedQuantity] = useState("");
  const [actualQuantity, setActualQuantity] = useState("");
  const [tempLocation, setTempLocation] = useState("");
  const [pottingDueDate, setPottingDueDate] = useState("");
  const [potSize, setPotSize] = useState("");
  const [ageYear, setAgeYear] = useState("");
  const [placementType, setPlacementType] = useState("");
  const [placement, setPlacement] = useState<InboundPlacementSelection | null>(
    null,
  );
  const [worker, setWorker] = useState("");
  const [memo, setMemo] = useState("");

  if (!open) return null;

  const flaskType = inboundType === "FLASK_SEEDLING";
  const selectedVariety =
    varieties.find((variety) => variety.id === varietyId) ??
    varieties[0] ??
    null;

  return (
    <InventoryDialogShell
      className="max-w-3xl"
      title="새 입고 등록"
      onClose={onClose}
    >
      <form
        className="mt-4 grid gap-3 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!flaskType && !placement) {
            window.alert("배치 위치를 선택해주세요.");
            return;
          }
          const normalizedNewGenus = newGenus.trim();
          const normalizedNewName = newName.trim();

          if (
            varietyMode === "new" &&
            (!normalizedNewGenus || !normalizedNewName)
          ) {
            window.alert("새 품종의 속과 품종명을 입력해주세요.");
            return;
          }

          void onSubmit({
            inboundDate,
            inboundType,
            varietyId:
              varietyMode === "existing" ? selectedVariety?.id : undefined,
            newVariety:
              varietyMode === "new"
                ? {
                    genus: normalizedNewGenus,
                    name: normalizedNewName,
                    defaultPotSize: newPotSize,
                    memo,
                  }
                : undefined,
            estimatedQuantity: toNumber(estimatedQuantity),
            tempLocation: tempLocation.trim() || undefined,
            pottingDueDate: pottingDueDate || undefined,
            placement:
              flaskType || !placement
                ? undefined
                : {
                    quantity: Number(actualQuantity),
                    potSize: potSize.trim() || undefined,
                    ageYear: toNumber(ageYear),
                    placementType: placementType.trim() || undefined,
                    bedZoneId: placement.bedZoneId,
                    startPosition: placement.startPosition,
                    endPosition: placement.endPosition,
                  },
            worker: worker.trim() || undefined,
            memo: memo.trim() || undefined,
          });
        }}
      >
        <FormField label="입고일">
          <Input
            className="h-9"
            required
            type="date"
            value={inboundDate}
            onChange={(event) => setInboundDate(event.target.value)}
          />
        </FormField>
        <FormField label="입고 유형">
          <NativeSelect
            className="h-9"
            value={inboundType}
            onChange={(event) =>
              setInboundType(event.target.value as InboundType)
            }
          >
            {Object.entries(INBOUND_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label="품종 선택 방식">
          <NativeSelect
            className="h-9"
            value={varietyMode}
            onChange={(event) =>
              setVarietyMode(event.target.value as "existing" | "new")
            }
          >
            <option value="existing">기존 품종</option>
            <option value="new">새 품종</option>
          </NativeSelect>
        </FormField>
        {varietyMode === "existing" ? (
          <VarietySearchField
            selectedVariety={selectedVariety}
            varieties={varieties}
            onSelect={(variety) => setVarietyId(variety.id)}
          />
        ) : (
          <div className="grid gap-3 md:col-span-2 md:grid-cols-3">
            <VarietyCreatableFields
              genus={newGenus}
              genusLabel="새 속"
              name={newName}
              nameLabel="새 품종명"
              varieties={varieties}
              onGenusChange={setNewGenus}
              onNameChange={setNewName}
            />
            <PotSizeInput
              label="기본 화분"
              value={newPotSize}
              onChange={setNewPotSize}
            />
          </div>
        )}
        {flaskType ? (
          <>
            <FormField label="예상 수량">
              <Input
                className="h-9"
                required
                type="number"
                value={estimatedQuantity}
                onChange={(event) => setEstimatedQuantity(event.target.value)}
              />
            </FormField>
            <FormField label="임시 위치">
              <Input
                className="h-9"
                value={tempLocation}
                onChange={(event) => setTempLocation(event.target.value)}
              />
            </FormField>
            <FormField label="포트 작업 예정일">
              <Input
                className="h-9"
                type="date"
                value={pottingDueDate}
                onChange={(event) => setPottingDueDate(event.target.value)}
              />
            </FormField>
          </>
        ) : (
          <>
            <FormField label="실제 수량">
              <Input
                className="h-9"
                required
                type="number"
                value={actualQuantity}
                onChange={(event) => setActualQuantity(event.target.value)}
              />
            </FormField>
            <PotSizeInput
              label="화분 크기"
              value={potSize}
              onChange={setPotSize}
            />
            <FormField label="초기 년생">
              <Input
                className="h-9"
                type="number"
                value={ageYear}
                onChange={(event) => setAgeYear(event.target.value)}
              />
            </FormField>
            <InboundPlacementField
              houses={houses}
              value={placement}
              onChange={(nextPlacement) => {
                setPlacement(nextPlacement);
                setPlacementType("");
              }}
            />
            <InboundPlacementTypeField
              value={placementType}
              onChange={setPlacementType}
            />
          </>
        )}
        <FormField label="작업자">
          <Input
            className="h-9"
            value={worker}
            onChange={(event) => setWorker(event.target.value)}
          />
        </FormField>
        <label className="space-y-1 text-xs font-semibold text-[#425047] md:col-span-2">
          <span>메모</span>
          <Textarea
            className="min-h-24"
            value={memo}
            onChange={(event) => setMemo(event.target.value)}
          />
        </label>
        <div className="flex justify-end gap-2 md:col-span-2">
          <button
            className="rounded-md border border-[#d4dbd5] px-4 py-2 text-sm font-semibold"
            type="button"
            onClick={onClose}
          >
            취소
          </button>
          <button
            className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-white"
            type="submit"
          >
            저장
          </button>
        </div>
      </form>
    </InventoryDialogShell>
  );
}

type VarietySelectOption = {
  label: string;
  value: number;
  variety: Variety;
};

function VarietySearchField({
  selectedVariety,
  varieties,
  onSelect,
}: {
  selectedVariety: Variety | null;
  varieties: Variety[];
  onSelect: (variety: Variety) => void;
}) {
  const options = varieties.map(toVarietyOption);
  const selectedOption = selectedVariety
    ? toVarietyOption(selectedVariety)
    : null;

  function handleChange(option: SingleValue<VarietySelectOption>) {
    if (!option) {
      return;
    }
    onSelect(option.variety);
  }

  return (
    <label className="space-y-1 text-xs font-semibold text-[#425047]">
      <span>품종</span>
      <Select<VarietySelectOption, false>
        isClearable={false}
        noOptionsMessage={() => "검색 결과가 없습니다."}
        options={options}
        placeholder="품종명 또는 속명 검색"
        styles={selectStyles}
        value={selectedOption}
        onChange={handleChange}
      />
    </label>
  );
}

function toVarietyOption(variety: Variety): VarietySelectOption {
  return {
    label: `${variety.name} ${variety.genus}`,
    value: variety.id,
    variety,
  };
}

const selectStyles = {
  control: (base: CSSObjectWithLabel, state: { isFocused: boolean }) => ({
    ...base,
    minHeight: 38,
    borderRadius: 6,
    borderColor: state.isFocused ? "#159447" : "#d7ddd8",
    boxShadow: state.isFocused ? "0 0 0 1px #159447" : "none",
    "&:hover": {
      borderColor: state.isFocused ? "#159447" : "#d7ddd8",
    },
  }),
  valueContainer: (base: CSSObjectWithLabel) => ({
    ...base,
    padding: "0 10px",
  }),
  placeholder: (base: CSSObjectWithLabel) => ({
    ...base,
    color: "#7d887f",
    fontSize: 14,
  }),
  input: (base: CSSObjectWithLabel) => ({
    ...base,
    fontSize: 14,
  }),
  singleValue: (base: CSSObjectWithLabel) => ({
    ...base,
    color: "#17251b",
    fontSize: 14,
    fontWeight: 600,
  }),
  menu: (base: CSSObjectWithLabel) => ({
    ...base,
    borderRadius: 8,
    overflow: "hidden",
    zIndex: 40,
  }),
  option: (
    base: CSSObjectWithLabel,
    state: { isSelected: boolean; isFocused: boolean },
  ) => ({
    ...base,
    backgroundColor: state.isSelected
      ? "#eaf7eb"
      : state.isFocused
        ? "#f3f9f3"
        : "#ffffff",
    color: "#17251b",
    padding: "8px 12px",
  }),
} satisfies Record<string, unknown>;

export function InboundPottingDialog({
  open,
  record,
  houses,
  onClose,
  onSubmit,
}: {
  open: boolean;
  record: InboundRecord | null;
  houses: House[];
  onClose: () => void;
  onSubmit: (payload: InboundPottingPayload) => Promise<void>;
}) {
  const requestKey = useRef(createUuid());
  if (!open || !record) return null;

  return (
    <InventoryDialogShell
      className="max-w-3xl"
      title="포트 작업 즉시 실행"
      onClose={onClose}
    >
      <p className="rounded-md border border-[#cfe0d2] bg-[#f4f8f3] px-3 py-2 text-sm text-[#526057]">
        완료하면 작업 관리에 포트 작업이 자동으로 기록되고 결과 난 묶음이
        생성됩니다.
      </p>
      <PottingExecutionForm
        houses={houses}
        initialActualQuantity={record.estimatedQuantity}
        initialAgeYear={null}
        initialPotSize={null}
        initialWorker={record.worker}
        subject={record.varietyName}
        submitLabel="작업 실행 및 완료"
        onCancel={onClose}
        onSubmit={(values) =>
          onSubmit({
            ...values,
            idempotencyKey: requestKey.current,
          })
        }
      />
    </InventoryDialogShell>
  );
}

export function CancelDialog({
  open,
  title,
  description,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  onSubmit: (memo: string) => Promise<void>;
}) {
  const [memo, setMemo] = useState("");

  if (!open) return null;

  return (
    <InventoryDialogShell className="max-w-3xl" title={title} onClose={onClose}>
      {description ? (
        <p className="mt-3 text-sm text-[#657168]">{description}</p>
      ) : null}
      <form
        className="mt-4 space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void onSubmit(memo);
        }}
      >
        <label className="space-y-1 text-xs font-semibold text-[#425047]">
          <span>사유</span>
          <Textarea
            required
            className="min-h-24"
            value={memo}
            onChange={(event) => setMemo(event.target.value)}
          />
        </label>
        <div className="flex justify-end gap-2">
          <button
            className="rounded-md border border-[#d4dbd5] px-4 py-2 text-sm font-semibold"
            type="button"
            onClick={onClose}
          >
            닫기
          </button>
          <button
            className="rounded-md bg-[#a14545] px-4 py-2 text-sm font-semibold text-white"
            type="submit"
          >
            취소 확정
          </button>
        </div>
      </form>
    </InventoryDialogShell>
  );
}
