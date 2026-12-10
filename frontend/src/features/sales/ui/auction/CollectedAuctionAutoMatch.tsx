"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { requestApi } from "@/shared/api/client";
import type { components } from "@/shared/api/generated/openapi";
import { DataTableCreateButton } from "@/shared/ui/DataTableCreateButton";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/primitives/dialog";
import { salesQueryKeys } from "../../model/salesQueryKeys";
import { Button } from "@/shared/ui/primitives/button";

export function CollectedAuctionAutoMatch({ enabled }: { enabled: boolean }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const preview = useQuery({
    queryKey: salesQueryKeys.collectedResults.matchPreview,
    enabled: open,
    staleTime: 0,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      requestApi<components["schemas"]["AutoMatchPreview"]>(
        "/auction-results/auto-match/preview",
        { signal },
      ),
  });
  const match = useMutation({
    mutationFn: (rulesVersion: number) =>
      requestApi<components["schemas"]["AutoMatchResult"]>(
        `/auction-results/auto-match?rulesVersion=${rulesVersion}`,
        { method: "POST" },
      ),
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({
          queryKey: salesQueryKeys.collectedResults.matchPreview,
        }),
        client.invalidateQueries({
          queryKey: salesQueryKeys.collectedResults.groups,
        }),
        client.invalidateQueries({
          queryKey: salesQueryKeys.collectedResults.rows,
        }),
        client.invalidateQueries({
          queryKey: salesQueryKeys.collectedResults.reviews,
        }),
        client.invalidateQueries({ queryKey: salesQueryKeys.auction.all }),
        client.invalidateQueries({ queryKey: salesQueryKeys.slips.all }),
      ]),
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (match.isPending) return;
        if (next) match.reset();
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <DataTableCreateButton
          className="hover:bg-[#117d3c] disabled:opacity-40"
          disabled={!enabled}
        >
          자동 매칭
        </DataTableCreateButton>
      </DialogTrigger>
      <DialogContent
        className="max-w-md space-y-4 rounded-lg p-5"
        showCloseButton={false}
      >
        <DialogTitle className="text-lg font-bold text-foreground">
          경매 결과 자동 매칭
        </DialogTitle>
        <DialogDescription className="text-sm text-[#435047]">
          전체 미연결 결과를 확인합니다. 바로 연결할 행은 확정하고, 사람이
          확인할 행은 검토 필요로 표시합니다.
        </DialogDescription>
        {!match.data && !match.isPending && (
          <div aria-live="polite" className="text-sm text-[#435047]">
            {preview.isFetching && <p>연결 가능한 결과를 계산하고 있습니다.</p>}
            {preview.error && <p role="alert">{preview.error.message}</p>}
            {preview.data && !preview.isFetching && (
              <>
                <p>
                  연결 예정{" "}
                  {preview.data.proposedCount?.toLocaleString("ko-KR")}건 · 검토
                  필요 {preview.data.reviewCount?.toLocaleString("ko-KR")}건 ·
                  미연결 전체{" "}
                  {preview.data.pendingCount?.toLocaleString("ko-KR")}건
                </p>
                {preview.data.searchLimitReached && (
                  <p>일부 결과는 상세에서 검토해 주세요.</p>
                )}
              </>
            )}
          </div>
        )}
        {match.isPending && (
          <p role="status" className="text-sm text-[#435047]">
            경매 결과를 매칭하고 있습니다.
          </p>
        )}
        {match.data && (
          <div role="status" className="space-y-1 text-sm text-[#435047]">
            <p>
              연결 완료 {match.data.confirmedCount?.toLocaleString("ko-KR")}건 ·
              검토 필요 {match.data.reviewCount?.toLocaleString("ko-KR")}건 ·
              미연결 {match.data.remainingCount?.toLocaleString("ko-KR")}건
            </p>
            {match.data.searchLimitReached && (
              <p>일부 결과는 상세에서 검토해 주세요.</p>
            )}
          </div>
        )}
        {match.error && (
          <p role="alert" className="text-sm text-red-700">
            {match.error.message}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <DialogClose asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-sm"
              disabled={match.isPending}
            >
              {match.data ? "닫기" : "취소"}
            </Button>
          </DialogClose>
          {!match.data && (
            <Button
              type="button"
              size="sm"
              className="text-sm"
              disabled={
                match.isPending ||
                preview.isFetching ||
                !preview.data?.pendingCount ||
                preview.data.rulesVersion === undefined
              }
              onClick={() => {
                const version = preview.data?.rulesVersion;
                if (version !== undefined) match.mutate(version);
              }}
            >
              {match.isPending ? "매칭 중…" : "매칭 실행"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
