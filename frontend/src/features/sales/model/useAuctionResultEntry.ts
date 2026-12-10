import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createUuid } from "@/shared/lib/id";
import { createAuctionResult } from "../api/salesApi";
import type { AuctionResultFormPayload } from "../api/types";
import { createAuctionRequestKeys } from "../lib/auctionRequestKeys";
import { salesQueryKeys } from "./salesQueryKeys";

export function useAuctionResultEntry() {
  const client = useQueryClient();
  const [requestKeys] = useState(() =>
    createAuctionRequestKeys(createUuid, () => window.sessionStorage),
  );
  const mutation = useMutation({
    mutationFn: async ({
      lotId,
      payload,
    }: {
      lotId: number;
      payload: AuctionResultFormPayload;
    }) => {
      const idempotencyKey = requestKeys.get(lotId, "RESULT");
      await createAuctionResult(lotId, {
        idempotencyKey,
        auctionDate: payload.auctionDate,
        attemptNo: null,
        attemptStatus: payload.attemptStatus,
        failedReason: payload.failedReason,
        memo: payload.memo,
        resultLines: payload.resultLines,
      });
      requestKeys.complete(lotId, "RESULT", idempotencyKey);
    },
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: salesQueryKeys.auction.all }),
        client.invalidateQueries({ queryKey: salesQueryKeys.slips.all }),
      ]);
    },
  });

  async function submit(lotId: number, payload: AuctionResultFormPayload) {
    await mutation.mutateAsync({ lotId, payload });
  }

  return { submit, pending: mutation.isPending, error: mutation.error };
}
