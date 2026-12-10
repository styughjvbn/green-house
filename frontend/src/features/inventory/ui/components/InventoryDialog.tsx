"use client";

import { useState } from "react";
import type {
  MaterialPayload,
  Variety,
  VarietyPayload,
} from "../../model/types";

import { ColorField } from "../common/ColorField";
import { PotSizeInput } from "../common/PotSizeInput";
import { VarietyCreatableFields } from "../common/VarietyCreatableFields";
import { Input } from "@/shared/ui/primitives/input";
import { NativeSelect } from "@/shared/ui/primitives/native-select";
import { Textarea } from "@/shared/ui/primitives/textarea";
import { InventoryDialogShell } from "../common/InventoryDialogShell";
import { FormField } from "@/shared/ui/FormField";
import { InlineError } from "@/shared/ui/InlineError";
import { Button } from "@/shared/ui/primitives/button";

type InventoryDialogProps =
  | {
      kind: "variety";
      open: boolean;
      varieties: Variety[];
      onClose: () => void;
      onSubmit: (values: VarietyPayload) => void;
    }
  | {
      kind: "material";
      open: boolean;
      onClose: () => void;
      onSubmit: (values: MaterialPayload) => void;
    };

export function InventoryDialog(props: InventoryDialogProps) {
  if (!props.open) return null;

  if (props.kind === "variety") {
    return (
      <InventoryDialogShell title="새 품종 등록" onClose={props.onClose}>
        <VarietyDialogForm
          varieties={props.varieties}
          onClose={props.onClose}
          onSubmit={props.onSubmit}
        />
      </InventoryDialogShell>
    );
  }

  return (
    <InventoryDialogShell title="새 자재 등록" onClose={props.onClose}>
      <MaterialDialogForm onClose={props.onClose} onSubmit={props.onSubmit} />
    </InventoryDialogShell>
  );
}

function VarietyDialogForm({
  onClose,
  onSubmit,
  varieties,
}: {
  onClose: () => void;
  onSubmit: (values: VarietyPayload) => void;
  varieties: Variety[];
}) {
  const [form, setForm] = useState<VarietyPayload>({
    genus: "",
    name: "",
    alias: "",
    defaultPotSize: "",
    color: null,
    description: "",
    memo: "",
  });
  const [formError, setFormError] = useState<string | null>(null);

  return (
    <form
      className="mt-5 grid gap-3 md:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const genus = form.genus.trim();
        const name = form.name.trim();

        if (!genus || !name) {
          setFormError("속과 품종명을 입력해주세요.");
          return;
        }

        onSubmit({ ...form, genus, name });
        onClose();
      }}
    >
      <VarietyCreatableFields
        genus={form.genus}
        name={form.name}
        varieties={varieties}
        onGenusChange={(value) =>
          setForm((current) => ({ ...current, genus: value }))
        }
        onNameChange={(value) =>
          setForm((current) => ({ ...current, name: value }))
        }
      />
      <FormField label="별칭">
        <Input
          className="h-9"
          value={form.alias}
          onChange={(event) =>
            setForm((current) => ({
              ...current,
              alias: event.target.value,
            }))
          }
        />
      </FormField>
      <PotSizeInput
        label="기본 화분"
        value={form.defaultPotSize}
        onChange={(value) =>
          setForm((current) => ({ ...current, defaultPotSize: value }))
        }
      />
      <ColorField
        color={form.color}
        onChange={(color) => setForm((current) => ({ ...current, color }))}
      />
      <label className="space-y-1 text-xs font-semibold text-[#425047] md:col-span-2">
        <span>설명</span>
        <Textarea
          value={form.description}
          onChange={(event) =>
            setForm((current) => ({
              ...current,
              description: event.target.value,
            }))
          }
        />
      </label>
      <label className="space-y-1 text-xs font-semibold text-[#425047] md:col-span-2">
        <span>메모</span>
        <Textarea
          value={form.memo}
          onChange={(event) =>
            setForm((current) => ({
              ...current,
              memo: event.target.value,
            }))
          }
        />
      </label>
      <InlineError className="md:col-span-2">{formError}</InlineError>
      <DialogActions onCancel={onClose} submitLabel="등록" />
    </form>
  );
}

function MaterialDialogForm({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (values: MaterialPayload) => void;
}) {
  const [form, setForm] = useState<MaterialPayload>({
    category: "자재",
    name: "",
    manufacturer: "",
    specification: "",
    stockQuantity: "",
    storageLocation: "",
    usage: "",
  });

  return (
    <form
      className="mt-5 grid gap-3 md:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(form);
        onClose();
      }}
    >
      <FormField label="자재 종류">
        <NativeSelect
          className="h-9"
          value={form.category}
          onChange={(event) =>
            setForm((current) => ({
              ...current,
              category: event.target.value as MaterialPayload["category"],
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
      <label className="space-y-1 text-xs font-semibold text-[#425047] md:col-span-2">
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
      <DialogActions onCancel={onClose} submitLabel="등록" />
    </form>
  );
}

function DialogActions({
  onCancel,
  submitLabel,
}: {
  onCancel: () => void;
  submitLabel: string;
}) {
  return (
    <div className="flex justify-end gap-2 pt-2 md:col-span-2">
      <Button variant="outline" type="button" onClick={onCancel}>
        취소
      </Button>
      <Button type="submit">{submitLabel}</Button>
    </div>
  );
}
