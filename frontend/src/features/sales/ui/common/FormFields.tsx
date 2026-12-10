import { useId, type ReactNode } from "react";
import { ReviewBadge, ReviewField, type InputReview } from "./InputReview";
import { Input } from "@/shared/ui/primitives/input";
import { NativeSelect } from "@/shared/ui/primitives/native-select";
import { Label } from "@/shared/ui/primitives/label";
import { cn } from "@/shared/lib/cn";

export function TextField({
  disabled = false,
  label,
  maxLength,
  min,
  onChange,
  required = false,
  review,
  type = "text",
  value,
}: {
  disabled?: boolean;
  label: string;
  maxLength?: number;
  min?: number;
  onChange: (value: string) => void;
  required?: boolean;
  review?: InputReview;
  type?: "date" | "number" | "text";
  value: string;
}) {
  const id = useId();
  return (
    <ReviewField
      id={`${id}-review`}
      review={review}
      disabled={disabled}
      className="block w-full"
    >
      <Label htmlFor={id} className="text-sm">
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
        {review ? <ReviewBadge /> : null}
      </Label>
      <Input
        id={id}
        aria-describedby={`${id}-review`}
        className={cn("mt-1", review && "border-amber-500 bg-amber-50")}
        disabled={disabled}
        maxLength={maxLength}
        min={type === "number" ? (min ?? 0) : undefined}
        required={required}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </ReviewField>
  );
}

export function SelectField({
  children,
  disabled = false,
  required = false,
  review,
  label,
  onChange,
  value,
}: {
  children: ReactNode;
  disabled?: boolean;
  required?: boolean;
  review?: InputReview;
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  const id = useId();
  return (
    <ReviewField
      id={`${id}-review`}
      review={review}
      disabled={disabled}
      className="block"
    >
      <Label htmlFor={id} className="text-sm">
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
        {review ? <ReviewBadge /> : null}
      </Label>
      <NativeSelect
        id={id}
        aria-describedby={`${id}-review`}
        required={required}
        className={cn("mt-1", review && "border-amber-500 bg-amber-50")}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </NativeSelect>
    </ReviewField>
  );
}
