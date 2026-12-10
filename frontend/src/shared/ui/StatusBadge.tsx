import type { ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/shared/lib/cn";

const statusBadgeVariants = cva(
  "inline-flex shrink-0 items-center font-bold whitespace-nowrap",
  {
    variants: {
      tone: {
        blue: "bg-info-soft text-info",
        green: "bg-success-soft text-success",
        orange: "bg-warning-soft text-warning",
        red: "bg-destructive-soft text-destructive",
        gray: "bg-neutral-soft text-neutral",
      },
      size: {
        default: "px-2 py-1 text-[11px]",
        compact: "px-1.5 py-0.5 text-[10px]",
      },
      shape: {
        rounded: "rounded",
        pill: "rounded-full",
      },
    },
    defaultVariants: {
      size: "default",
      shape: "rounded",
    },
  },
);

export type StatusBadgeTone = NonNullable<
  VariantProps<typeof statusBadgeVariants>["tone"]
>;
export type StatusBadgeSize = NonNullable<
  VariantProps<typeof statusBadgeVariants>["size"]
>;

export function StatusBadge({
  children,
  className,
  shape,
  size,
  tone,
}: {
  children: ReactNode;
  className?: string;
  shape?: "rounded" | "pill";
  size?: StatusBadgeSize;
  tone: StatusBadgeTone;
}) {
  return (
    <span
      data-slot="status-badge"
      className={cn(statusBadgeVariants({ tone, size, shape }), className)}
    >
      {children}
    </span>
  );
}
