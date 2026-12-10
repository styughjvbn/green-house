import type { BedZone, OrchidGroup } from "@/entities/farm/types";
import { Button } from "@/shared/ui/primitives/button";

export default function CopiedOrchidGroupPanel({
  copiedOrchidGroup,
  resolvedZone,
  onClear,
  onPaste,
}: {
  copiedOrchidGroup: OrchidGroup;
  resolvedZone: BedZone | null;
  onClear: () => void;
  onPaste: () => void;
}) {
  return (
    <div className="mt-3 flex shrink-0 items-center justify-between gap-2 rounded-md border border-[#dbe8d8] bg-[#f5faf3] px-3 py-2 text-xs">
      <span className="min-w-0 truncate font-semibold text-[#34503b]">
        복사됨: {copiedOrchidGroup.varietyName} / {copiedOrchidGroup.quantity}분
      </span>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          size="sm"
          className="px-2.5"
          disabled={!resolvedZone}
          onClick={onPaste}
          type="button"
        >
          붙여넣기
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="px-2.5"
          onClick={onClear}
          type="button"
        >
          Clear
        </Button>
      </div>
    </div>
  );
}
