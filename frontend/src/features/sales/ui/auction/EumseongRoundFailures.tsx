"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { requestApi } from "@/shared/api/client";
import type { components } from "@/shared/api/generated/openapi";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/primitives/dialog";
import { salesQueryKeys } from "../../model/salesQueryKeys";

const endpoint = "/auction-results/eumseong-round-failures";
const previewKey = ["sales", "eumseong-round-failures"];

export function EumseongRoundFailures({
  enabled,
  initialDate,
}: {
  enabled: boolean;
  initialDate?: string;
}) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [reviewedRevision, setReviewedRevision] = useState<string>();
  const params = new URLSearchParams({ auctionDate: date });
  const preview = useQuery({
    queryKey: [...previewKey, date],
    enabled: open && Boolean(date),
    staleTime: 0,
    queryFn: ({ signal }) =>
      requestApi<components["schemas"]["EumseongRoundFailurePreview"]>(
        `${endpoint}?${params}`,
        { signal },
      ),
  });
  const register = useMutation({
    mutationFn: (revision: string) => {
      const requestParams = new URLSearchParams(params);
      requestParams.set("revision", revision);
      return requestApi<
        components["schemas"]["EumseongRoundFailureRegistration"]
      >(`${endpoint}?${requestParams}`, { method: "POST" });
    },
    onSuccess: async () => {
      setReviewedRevision(undefined);
      await Promise.all([
        client.invalidateQueries({ queryKey: previewKey }),
        client.invalidateQueries({ queryKey: salesQueryKeys.auction.all }),
        client.invalidateQueries({ queryKey: salesQueryKeys.slips.all }),
      ]);
    },
    onError: () => client.invalidateQueries({ queryKey: previewKey }),
  });

  const candidates = preview.data?.candidates ?? [];
  const revision = preview.data?.revision ?? undefined;
  const ready = preview.data?.readiness === "READY";
  const reviewed = revision !== undefined && reviewedRevision === revision;
  const canRegister = ready && candidates.length > 0 && reviewed;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (register.isPending) return;
        if (next) {
          setDate(initialDate ?? "");
          setReviewedRevision(undefined);
          register.reset();
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          disabled={!enabled}
          className="rounded-md border border-[#b8d8be] bg-white px-3 py-1.5 text-sm font-semibold text-[#246b38] disabled:opacity-40"
        >
          음성 유찰 등록
        </button>
      </DialogTrigger>
      <DialogContent
        className="max-w-md space-y-4 rounded-lg p-5"
        showCloseButton={false}
      >
        <DialogTitle className="text-lg font-bold text-[#17251b]">
          음성 회차 유찰 등록
        </DialogTitle>
        <DialogDescription className="text-sm text-[#435047]">
          선택한 회차의 낙찰 결과를 확인한 뒤, 결과지에 빠진 잔량을 추정 유찰로
          등록합니다.
        </DialogDescription>
        <label className="flex items-center gap-3 text-sm font-medium">
          경매일
          <input
            type="date"
            value={date}
            disabled={register.isPending}
            className="rounded-md border border-[#dbe3d9] bg-white px-2 py-1.5"
            onChange={(event) => {
              setDate(event.target.value);
              setReviewedRevision(undefined);
              register.reset();
            }}
          />
        </label>
        <div aria-live="polite" className="space-y-2 text-sm text-[#435047]">
          {date && preview.isFetching && (
            <p>회차와 대상 LOT를 확인하고 있습니다.</p>
          )}
          {preview.error && <p role="alert">{preview.error.message}</p>}
          {preview.data?.readiness === "ROUND_UNCONFIRMED" && (
            <p>해당 날짜의 aT 일별 난 경매 실적을 아직 확인할 수 없습니다.</p>
          )}
          {preview.data?.readiness === "RESULTS_PENDING" && (
            <p>
              이 회차까지 미확정 경매 결과 {preview.data.pendingCount ?? 0}건을
              먼저 확인해 주세요.
            </p>
          )}
          {preview.data?.readiness === "SEARCH_LIMIT_REACHED" && (
            <p>대상 LOT가 너무 많아 한 번에 확인할 수 없습니다.</p>
          )}
          {ready && candidates.length === 0 && !register.data && (
            <p>등록할 유찰 잔량이 없습니다.</p>
          )}
          {candidates.length > 0 && (
            <>
              <p>등록 예정 {candidates.length.toLocaleString("ko-KR")}개 LOT</p>
              <ul className="max-h-52 divide-y overflow-y-auto rounded-md border border-[#dbe3d9] px-3">
                {candidates.map((lot) => (
                  <li
                    key={lot.lotId}
                    className="flex justify-between gap-3 py-2"
                  >
                    <span>
                      {lot.varietyName} · LOT {lot.lotId} · 출하{" "}
                      {lot.shipmentDate}
                    </span>
                    <span className="shrink-0">{lot.quantity}분</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {register.data && (
            <p role="status">
              유찰 {register.data.registeredCount ?? 0}개 LOT를 등록했습니다.
            </p>
          )}
          {register.error && <p role="alert">{register.error.message}</p>}
        </div>
        {ready && candidates.length > 0 && (
          <label className="flex items-start gap-2 text-sm text-[#26352c]">
            <input
              type="checkbox"
              checked={reviewed}
              disabled={register.isPending}
              className="mt-1"
              onChange={(event) =>
                setReviewedRevision(event.target.checked ? revision : undefined)
              }
            />
            이 회차까지의 낙찰 결과를 모두 확인했습니다.
          </label>
        )}
        <div className="flex justify-end gap-2">
          <DialogClose asChild>
            <button
              type="button"
              disabled={register.isPending}
              className="rounded-md border border-[#dbe3d9] px-3 py-1.5 text-sm"
            >
              닫기
            </button>
          </DialogClose>
          <button
            type="button"
            disabled={!canRegister || preview.isFetching || register.isPending}
            className="rounded-md bg-[#159447] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
            onClick={() => {
              if (revision) register.mutate(revision);
            }}
          >
            {register.isPending ? "등록 중…" : "유찰 등록"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
