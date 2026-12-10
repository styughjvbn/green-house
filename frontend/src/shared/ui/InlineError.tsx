import type { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";

/**
 * Inline error or validation message announced to screen readers. Use instead
 * of window.alert so the message stays next to the control it concerns.
 */
export function InlineError({
  children,
  className,
}: {
  children?: ReactNode;
  className?: string;
}) {
  if (!children) return null;
  return (
    <p
      role="alert"
      data-slot="inline-error"
      className={cn(
        "rounded-md border border-destructive-border bg-destructive-soft px-3 py-2 text-sm font-medium text-destructive",
        className,
      )}
    >
      {children}
    </p>
  );
}
