import { StatusBadge } from "@/shared/ui/StatusBadge";
export function WorkCorrectionBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <StatusBadge size="compact" tone="orange" className="py-px">
      보정 {count}건
    </StatusBadge>
  );
}
