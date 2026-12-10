"use client";

import { useSearchParams } from "next/navigation";
import { useUrlSearchParamsWriter } from "@/shared/lib/useUrlSearchParamsWriter";
import { PaymentAllocationWorkspace } from "./payment/PaymentAllocationWorkspace";
import { UnassignedReceiptView } from "./payment/UnassignedReceiptView";
import { TabLayout } from "@/shared/ui/TabLayout";
import { AuctionSettlementView } from "./auction/AuctionSettlementView";
import { Button } from "@/shared/ui/primitives/button";

export function SalesSettlementPage() {
  const view = useSearchParams().get("view");
  const receipts = view === "receipts";
  const allocations = view === "allocations";
  const write = useUrlSearchParamsWriter();
  return (
    <main className="h-full min-h-0">
      <TabLayout>
        <nav aria-label="수납 업무" className="flex gap-2">
          <Button
            type="button"
            aria-pressed={!receipts && !allocations}
            variant="outline"
            onClick={() => write((p) => p.delete("view"), "push")}
          >
            경매 대금
          </Button>
          <Button
            type="button"
            aria-pressed={receipts}
            variant="outline"
            onClick={() => write((p) => p.set("view", "receipts"), "push")}
          >
            대상 미지정 수납
          </Button>
          <Button
            type="button"
            aria-pressed={allocations}
            variant="outline"
            onClick={() => write((p) => p.set("view", "allocations"), "push")}
          >
            배분·정정
          </Button>
        </nav>
        {allocations ? (
          <PaymentAllocationWorkspace />
        ) : receipts ? (
          <UnassignedReceiptView />
        ) : (
          <AuctionSettlementView />
        )}
      </TabLayout>
    </main>
  );
}
