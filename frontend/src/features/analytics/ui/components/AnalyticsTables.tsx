import Link from "next/link";
import type { Route } from "next";
import { AlertTriangle, Info, TrendingUp } from "lucide-react";
import type { AnalyticsSlipSummary, SalesInsight } from "../../model/types";
import { Panel } from "./AnalyticsCharts";
import { formatWon } from "./AnalyticsSummary";
import { StatusBadge } from "@/shared/ui/StatusBadge";

export function SlipTable({
  title,
  slips,
  unpaid = false,
}: {
  title: string;
  slips: AnalyticsSlipSummary[];
  unpaid?: boolean;
}) {
  return (
    <Panel title={title}>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[520px] text-[11px]">
          <thead className="bg-muted text-[#536057]">
            <tr>
              {[
                "전표 ID",
                "거래처",
                "판매일",
                "금액",
                ...(unpaid ? ["미입금 금액"] : []),
                "입금 상태",
              ].map((label) => (
                <th className="px-2 py-2 text-left font-semibold" key={label}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slips.length ? (
              slips.map((slip) => (
                <tr className="border-b border-[#e5e9e5]" key={slip.id}>
                  <td className="px-2 py-2">
                    <Link
                      className="font-semibold text-[#216d3a]"
                      href={`/sales?slipId=${slip.id}`}
                    >
                      {`#${slip.id}`}
                    </Link>
                  </td>
                  <td className="px-2 py-2">{slip.partnerName}</td>
                  <td className="px-2 py-2">{slip.saleDate}</td>
                  <td className="px-2 py-2">{formatWon(slip.totalAmount)}</td>
                  {unpaid ? (
                    <td className="px-2 py-2 font-semibold">
                      {formatWon(slip.remainingAmount)}
                    </td>
                  ) : null}
                  <td className="px-2 py-2">
                    <PaymentBadge
                      category={slip.paymentCategory}
                      status={slip.paymentStatus}
                    />
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td
                  className="py-10 text-center text-[#758078]"
                  colSpan={unpaid ? 6 : 5}
                >
                  조건에 맞는 전표 없음
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Link
        className="mt-3 flex h-9 items-center justify-center rounded-md border border-[#d7ded8] text-xs font-semibold"
        href={unpaid ? "/sales" : "/sales"}
      >
        {unpaid ? "전체 미입금 전표 보기" : "전체 전표 보기"}
      </Link>
    </Panel>
  );
}

export function InsightsPanel({ items }: { items: SalesInsight[] }) {
  return (
    <Panel title="한눈에 보는 인사이트">
      <div className="mt-2 divide-y divide-[#e5e9e5]">
        {items.map((item) => {
          const Icon = insightIcon(item.tone);
          return (
            <div
              className="flex min-h-12 items-center gap-3 py-2"
              key={`${item.tone}-${item.text}`}
            >
              <span
                className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${insightTone(item.tone)}`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <p className="min-w-0 flex-1 text-[11px] text-[#4b5750]">
                {item.text}
              </p>
              {item.actionLabel && item.actionHref ? (
                <Link
                  className="shrink-0 rounded border border-[#d7ded8] px-2 py-1 text-[10px] font-semibold"
                  href={item.actionHref as Route}
                >
                  {item.actionLabel}
                </Link>
              ) : null}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function insightTone(tone: SalesInsight["tone"]) {
  return (
    {
      green: "bg-[#eaf7ed] text-primary",
      red: "bg-destructive-soft text-[#e04251]",
      orange: "bg-[#fff6e5] text-[#d48a16]",
      blue: "bg-info-soft text-[#347fd4]",
    }[tone] ?? "bg-neutral-soft text-[#526058]"
  );
}

function insightIcon(tone: SalesInsight["tone"]) {
  return (
    {
      green: TrendingUp,
      red: AlertTriangle,
      orange: AlertTriangle,
      blue: Info,
    }[tone] ?? Info
  );
}

function PaymentBadge({
  category,
  status,
}: {
  category: AnalyticsSlipSummary["paymentCategory"];
  status: string;
}) {
  return (
    <StatusBadge
      size="compact"
      tone={
        category === "PAID"
          ? "green"
          : category === "PARTIAL"
            ? "orange"
            : "red"
      }
    >
      {status}
    </StatusBadge>
  );
}
