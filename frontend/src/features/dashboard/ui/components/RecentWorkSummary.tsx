import Link from "next/link";
import type { WorkAnalyticsItem } from "@/features/analytics";
import { getRecentWorkLabel } from "../../lib/dashboardView";
import { DashboardEmptyText, DashboardPanel } from "./DashboardPanel";

export function RecentWorkSummary({
  records,
}: {
  records: WorkAnalyticsItem[];
}) {
  return (
    <DashboardPanel title="최근 작업 요약">
      <div className="divide-y divide-border-subtle">
        {records.map((record) => (
          <Link
            key={record.id}
            className="grid grid-cols-[1fr_110px_1fr_16px] items-center gap-3 py-3 text-sm"
            href="/work-records"
          >
            <span className="font-semibold text-foreground-subtle">
              {record.workType}
            </span>
            <span className="text-[#5c6a60]">{record.workDate}</span>
            <span className="truncate text-[#5c6a60]">
              {getRecentWorkLabel(record)}
            </span>
            <span className="text-[#8a968f]">›</span>
          </Link>
        ))}
        {records.length === 0 ? (
          <DashboardEmptyText text="최근 작업 이력이 없습니다." />
        ) : null}
      </div>
      <Link
        className="mt-3 flex h-10 items-center justify-center rounded-md border border-border text-sm font-semibold text-foreground-subtle"
        href="/work-records"
      >
        작업 이력 전체 보기
      </Link>
    </DashboardPanel>
  );
}
