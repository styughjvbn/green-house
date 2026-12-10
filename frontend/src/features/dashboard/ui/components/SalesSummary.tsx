import Link from "next/link";
import type { AnalyticsSlipSummary } from "@/features/analytics";
import { getPaymentStatusLabel } from "../../lib/dashboardView";
import { DashboardMetric, DashboardPanel } from "./DashboardPanel";

export function SalesSummary({
  salesSlips,
  totalAmount,
  unpaidCount,
}: {
  salesSlips: AnalyticsSlipSummary[];
  totalAmount: number;
  unpaidCount: number;
}) {
  return (
    <DashboardPanel
      title="판매 요약"
      action={
        <span className="rounded-md border border-border px-3 py-1.5 text-xs font-semibold">
          이번 달
        </span>
      }
    >
      <div className="grid grid-cols-3 rounded-md border border-border-subtle text-sm">
        <DashboardMetric label="전표 수" value={`${salesSlips.length}건`} />
        <DashboardMetric
          label="판매 금액"
          value={`${totalAmount.toLocaleString()}원`}
        />
        <DashboardMetric
          label="미입금 전표"
          value={`${unpaidCount}건`}
          warning
        />
      </div>
      <div className="mt-3 divide-y divide-border-subtle">
        {salesSlips.map((slip) => (
          <Link
            key={slip.id}
            className="grid grid-cols-[1fr_1fr_90px_56px] items-center gap-2 py-2 text-sm"
            href="/sales/slips"
          >
            <span className="font-semibold text-foreground-subtle">
              {`#${slip.id}`}
            </span>
            <span className="truncate text-[#5c6a60]">{slip.partnerName}</span>
            <span className="text-right font-bold">
              {slip.totalAmount.toLocaleString()}원
            </span>
            <span
              className={`rounded-md px-2 py-1 text-center text-xs font-bold ${
                slip.paymentCategory === "UNPAID"
                  ? "bg-warning-soft text-[#d88400]"
                  : "bg-success-soft text-success"
              }`}
            >
              {getPaymentStatusLabel(slip)}
            </span>
          </Link>
        ))}
      </div>
    </DashboardPanel>
  );
}
