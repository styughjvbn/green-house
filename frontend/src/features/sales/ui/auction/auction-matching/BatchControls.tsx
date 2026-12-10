import type { BatchNavigation } from "./useMatchingBatches";

export function BatchControls({ navigation }: { navigation: BatchNavigation }) {
  if (!navigation.pending && !navigation.error) return null;
  return (
    <div className="flex items-center justify-end gap-2 px-2 py-1 text-xs text-[#5c6960]">
      <span role={navigation.error ? "alert" : "status"} className="mr-auto">
        {navigation.error || "불러오는 중…"}
      </span>
      {/* TODO: 묶음 이동 UI를 다시 검토한다.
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
      */}
    </div>
  );
}
