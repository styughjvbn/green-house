import type { ReactNode } from "react";

export function DetailRow({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2 text-xs leading-5">
      <dt className="font-semibold text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-foreground">{value || "-"}</dd>
    </div>
  );
}
