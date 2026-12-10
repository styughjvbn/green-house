"use client";

import { FormField } from "@/shared/ui/FormField";
import { Input } from "@/shared/ui/primitives/input";

type TextFieldProps = {
  disabled?: boolean;
  label: string;
  max?: string;
  onChange: (value: string) => void;
  required?: boolean;
  selectOnFocus?: boolean;
  type?: "date" | "number" | "text";
  value: string;
};

export function TextField({
  disabled = false,
  label,
  max,
  onChange,
  required = false,
  selectOnFocus = false,
  type = "text",
  value,
}: TextFieldProps) {
  return (
    <FormField className="text-sm" label={label}>
      <Input
        disabled={disabled}
        max={max}
        required={required}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onFocus={(event) => {
          if (selectOnFocus) event.currentTarget.select();
        }}
      />
    </FormField>
  );
}
