import type { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";

/**
 * Wraps one control with its visible label. The control is nested inside the
 * label element, so no id wiring is needed for click-to-focus.
 */
export function FormField({
  children,
  className,
  hint,
  label,
  labelClassName,
  required = false,
}: {
  children: ReactNode;
  className?: string;
  hint?: ReactNode;
  label: ReactNode;
  labelClassName?: string;
  required?: boolean;
}) {
  return (
    <label
      data-slot="form-field"
      className={cn(
        "flex min-w-0 flex-col gap-1 text-xs font-semibold text-foreground-subtle",
        className,
      )}
    >
      <span className={labelClassName}>
        {label}
        {required ? (
          <span className="text-destructive" aria-hidden="true">
            {" "}
            *
          </span>
        ) : null}
      </span>
      {children}
      {hint ? (
        <span className="text-[11px] font-normal text-muted-foreground">
          {hint}
        </span>
      ) : null}
    </label>
  );
}
