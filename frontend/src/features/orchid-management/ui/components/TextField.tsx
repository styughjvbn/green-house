"use client";

import type { ReactNode } from "react";
import { FormField } from "@/shared/ui/FormField";
import { Input } from "@/shared/ui/primitives/input";
import { NativeSelect } from "@/shared/ui/primitives/native-select";

export default function TextField({
  disabled = false,
  label,
  min,
  max,
  onBlur,
  onChange,
  required = false,
  step,
  type = "text",
  value,
}: {
  disabled?: boolean;
  label: string;
  max?: number;
  min?: number;
  onBlur?: () => void;
  onChange: (value: string) => void;
  required?: boolean;
  step?: number;
  type?: "date" | "number" | "text";
  value: string;
}) {
  return (
    <FormField className="text-sm" label={label}>
      <Input
        className="h-9 px-2"
        disabled={disabled}
        max={type === "number" ? max : undefined}
        min={type === "number" ? (min ?? 0) : undefined}
        required={required}
        step={type === "number" ? step : undefined}
        type={type}
        value={value}
        onBlur={onBlur}
        onChange={(event) => onChange(event.target.value)}
      />
    </FormField>
  );
}

export function SelectField({
  children,
  label,
  onChange,
  value,
}: {
  children: ReactNode;
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <FormField className="text-sm" label={label}>
      <NativeSelect
        className="h-9 px-2"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </NativeSelect>
    </FormField>
  );
}
