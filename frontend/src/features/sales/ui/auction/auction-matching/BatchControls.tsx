import { toolButton } from "./matchingPaneStyles";
import type { BatchNavigation } from "./useMatchingBatches";

export function BatchControls({
  navigation,
  direction,
}: {
  navigation: BatchNavigation;
  direction: -1 | 1;
}) {
  const hasMore = navigation.canMove(direction);
  if (!hasMore && (direction < 0 || (!navigation.pending && !navigation.error)))
    return null;
  return (
    <div className="flex items-center justify-end gap-2 px-2 py-1 text-xs text-[#5c6960]">
      {direction === 1 && (
        <span role={navigation.error ? "alert" : undefined} className="mr-auto">
          {navigation.error || (navigation.pending ? "불러오는 중…" : "")}
        </span>
      )}
      {hasMore && (
        <button
          type="button"
          className={toolButton}
          disabled={navigation.pending}
          onClick={() => navigation.move(direction)}
        >
          {direction === -1 ? "이전 묶음" : "다음 묶음"}
        </button>
      )}
    </div>
  );
}
