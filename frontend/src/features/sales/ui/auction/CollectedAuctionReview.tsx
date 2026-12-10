"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Route } from "next";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { requestApi } from "@/shared/api/client";
import type { components } from "@/shared/api/generated/openapi";
import { salesHref } from "@/shared/config/routes";
import { Button } from "@/shared/ui/primitives/button";
import {
  label,
  numberLabel,
  statusLabels,
  statusStyles,
  type Result,
} from "./collectedAuctionDisplay";
import { salesQueryKeys } from "../../model/salesQueryKeys";

import {
  collectedAuctionReviewOptions,
  type CollectedAuctionReviewDetail as Review,
} from "./collectedAuctionReviewQueries";

type Correction = components["schemas"]["CorrectCollectedAuctionResult"];

const matchingReasonLabels: Record<
  NonNullable<Review["matchingReason"]>,
  string
> = {
  UNIQUE_SPLIT:
    "여러 출하 품목의 남은 수량을 합치면 결과 수량과 정확히 일치합니다.",
  COMMON_FEASIBLE_BATCH:
    "경매일 순으로 수량을 비교해 연결 가능한 출하 품목을 추천했습니다.",
  UNIQUE_FAILED_CANDIDATE:
    "경매일 당시 잔량과 품종·등급이 맞는 유찰 후보입니다.",
  NO_CANDIDATES: "경매 회차와 품종·등급 조건에 맞는 출하 품목이 없습니다.",
  INSUFFICIENT_QUANTITY:
    "후보 품목 한 건의 잔량으로 결과 전량을 연결하기 어렵습니다.",
  MULTIPLE_ALLOCATIONS:
    "가능한 배분이 여러 가지입니다. 연결할 출하 품목을 확인해주세요.",
  SEARCH_LIMIT: "한 번에 비교할 자료가 많아 수동 검토가 필요합니다.",
  HISTORICAL_REVIEW:
    "당시 잔량으로 찾은 출하 품목에 이후 경매 이력이 있습니다.",
  REVIEW_REQUIRED: "원문이나 정정값을 확인해주세요.",
};

const field = "min-w-0 rounded-md border border-input px-2 py-1.5 text-sm";
const link =
  "font-semibold text-accent-foreground underline-offset-4 hover:underline";
export function CollectedAuctionReview({
  row,
  onOpenMatching,
}: {
  row: Result;
  onOpenMatching: (trigger: HTMLButtonElement, preferredLotId?: number) => void;
}) {
  const resultId = row.resultId;
  const client = useQueryClient();
  const path = `/auction-results/${resultId}`;
  const reviewOptions = collectedAuctionReviewOptions(resultId);
  const review = useQuery(reviewOptions);

  function changed(value: Review) {
    client.setQueryData(reviewOptions.queryKey, value);
    void client.invalidateQueries({
      queryKey: ["sales", "fax-auction-result-groups"],
    });
    void client.invalidateQueries({
      queryKey: ["sales", "fax-auction-result-rows"],
    });
    void client.invalidateQueries({ queryKey: salesQueryKeys.auction.all });
    void client.invalidateQueries({ queryKey: salesQueryKeys.slips.all });
  }

  const correction = useMutation({
    mutationFn: (data: Correction) =>
      requestApi<Review>(`${path}/corrections`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      }),
    onSuccess: changed,
  });
  return (
    <ReviewForm
      key={`${review.data?.observationId}/${review.data?.correctionId}/${review.data?.status}`}
      row={row}
      review={review.data}
      loading={resultId != null && review.isPending}
      error={review.error?.message ?? correction.error?.message}
      pending={correction.isPending}
      onCorrect={correction.mutate}
      onOpenMatching={onOpenMatching}
    />
  );
}

function ReviewForm({
  row,
  review = {},
  loading,
  error,
  pending,
  onCorrect,
  onOpenMatching,
}: {
  row: Result;
  review?: Review;
  loading: boolean;
  error?: string;
  pending: boolean;
  onCorrect: (value: Correction) => void;
  onOpenMatching: (trigger: HTMLButtonElement, preferredLotId?: number) => void;
}) {
  const [correcting, setCorrecting] = useState(false);
  const lotRows = review.candidates ?? [];
  const existing = review.allocations ?? [];
  const values = review.values;
  const recommended = review.suggested ?? [];
  const primaryLotId =
    existing[0]?.lotId ??
    recommended[0]?.lotId ??
    lotRows[0]?.lotId ??
    review.historicalLotId;
  const primaryCandidate = lotRows.find((lot) => lot.lotId === primaryLotId);
  const status = review.status === "CONFIRMED" ? "CONFIRMED" : row.status;
  function submitCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const read = (key: string) => String(fields.get(key) ?? "").trim();
    const unitPrice = read("unitPrice");
    if (!review.observationId) return;
    onCorrect({
      observationId: review.observationId,
      reason: read("reason"),
      shipmentDate: read("shipmentDate") || undefined,
      itemName: read("itemName"),
      grade: read("grade"),
      quality: read("quality"),
      memo: read("memo"),
      quantity: Number(read("quantity")),
      unitPrice: unitPrice ? Number(unitPrice) : undefined,
      saleAmount: Number(read("saleAmount")),
    });
  }

  return (
    <section
      className="rounded-md border border-border p-3"
      aria-label="선택한 결과 행"
    >
      <header className="mb-2.5 flex min-h-8 flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <h3 className="text-sm font-semibold">
          {label(row.auctionNumber)} 결과 상세
        </h3>
        {review.correctable && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-expanded={correcting}
            disabled={pending}
            onClick={() => setCorrecting(!correcting)}
          >
            {correcting ? "정정 닫기" : "판독값 정정"}
          </Button>
        )}
      </header>

      <section
        className="flex min-w-0 flex-col gap-2"
        aria-label="출하 품목 연결 정보"
      >
        <h4 className="text-xs font-semibold">출하 품목 연결 정보</h4>
        <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
          <DetailItem name="연결 상태">
            <span className={status && statusStyles[status]}>
              {status === "CONFIRMED" || status === "CORRECTION_REQUIRED"
                ? statusLabels[status]
                : "미연결"}
            </span>
            {" · "}
            {numberLabel(values?.quantity ?? row.quantity, "분")}
          </DetailItem>
          {existing.length > 0 ? (
            <DetailItem name="연결된 품목">
              <ul className="space-y-1">
                {existing.map(
                  ({ lotId, quantity }) =>
                    lotId != null && (
                      <li key={lotId}>
                        <LotLink id={lotId} /> · {numberLabel(quantity, "분")}
                      </li>
                    ),
                )}
              </ul>
            </DetailItem>
          ) : (
            primaryLotId != null && (
              <DetailItem name={recommended.length ? "추천 품목" : "후보 품목"}>
                <LotLink id={primaryLotId} />
                {primaryCandidate?.varietyName &&
                  ` · ${primaryCandidate.varietyName}`}
                {recommended.length > 1 && ` 외 ${recommended.length - 1}건`}
                {primaryCandidate && (
                  <p className="mt-0.5 text-muted-foreground">
                    {primaryCandidate.shipmentDate &&
                      `${primaryCandidate.shipmentDate} 출하 · `}
                    연결 가능{" "}
                    {numberLabel(primaryCandidate.availableQuantity, "분")}
                  </p>
                )}
              </DetailItem>
            )
          )}
        </dl>
        {review.matchingReason && (
          <p className="text-xs text-muted-foreground">
            {matchingReasonLabels[review.matchingReason]}
            {review.historicalLotId != null &&
              review.historicalLotId !== primaryLotId && (
                <>
                  {" "}
                  <LotLink id={review.historicalLotId} />
                </>
              )}
          </p>
        )}
        {loading && (
          <p role="status" className="text-xs text-muted-foreground">
            출하 품목 연결 정보를 불러오는 중입니다.
          </p>
        )}
        {review.correctable && !loading && !lotRows.length && (
          <p className="text-xs text-muted-foreground">
            연결할 출하 품목 후보가 없습니다.
          </p>
        )}
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
        {row.resultId != null && (
          <div className="mt-auto flex justify-end pt-1">
            <Button
              type="button"
              size="sm"
              disabled={pending || loading}
              onClick={(event) =>
                onOpenMatching(event.currentTarget, primaryLotId)
              }
            >
              출하 품목 매칭 화면 열기
            </Button>
          </div>
        )}
      </section>

      {correcting && (
        <form
          onSubmit={submitCorrection}
          className="mt-3 grid gap-2 border-t border-border pt-3 sm:grid-cols-2"
        >
          <label className="grid gap-1 text-sm">
            품명
            <input
              className={field}
              name="itemName"
              required
              maxLength={150}
              defaultValue={values?.itemName}
            />
          </label>
          <label className="grid gap-1 text-sm">
            출하일
            <input
              className={field}
              name="shipmentDate"
              type="date"
              defaultValue={values?.shipmentDate}
            />
          </label>
          <label className="grid gap-1 text-sm">
            등급
            <input
              className={field}
              name="grade"
              maxLength={100}
              defaultValue={values?.grade}
            />
          </label>
          <label className="grid gap-1 text-sm">
            품질
            <input
              className={field}
              name="quality"
              maxLength={100}
              defaultValue={values?.quality}
            />
          </label>
          <label className="grid gap-1 text-sm">
            수량
            <input
              className={field}
              name="quantity"
              type="number"
              min={1}
              required
              defaultValue={values?.quantity}
            />
          </label>
          <label className="grid gap-1 text-sm">
            단가
            <input
              className={field}
              name="unitPrice"
              type="number"
              min={0}
              defaultValue={values?.unitPrice}
            />
          </label>
          <label className="grid gap-1 text-sm">
            판매금액
            <input
              className={field}
              name="saleAmount"
              type="number"
              min={0}
              required
              defaultValue={values?.saleAmount}
            />
          </label>
          <label className="grid gap-1 text-sm">
            메모
            <input
              className={field}
              name="memo"
              maxLength={1000}
              defaultValue={values?.memo}
            />
          </label>
          <label className="grid gap-1 text-sm sm:col-span-2">
            정정 사유
            <input className={field} name="reason" required maxLength={500} />
          </label>
          <Button
            type="submit"
            size="sm"
            className="justify-self-start"
            disabled={pending}
          >
            정정 저장
          </Button>
        </form>
      )}
    </section>
  );
}

function DetailItem({ name, children }: { name: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{name}</dt>
      <dd className="min-w-0 break-words whitespace-pre-wrap">{children}</dd>
    </>
  );
}

function LotLink({ id }: { id: number }) {
  return (
    <Link className={link} href={salesHref("auction", { lotId: id }) as Route}>
      출하 품목 #{id}
    </Link>
  );
}
