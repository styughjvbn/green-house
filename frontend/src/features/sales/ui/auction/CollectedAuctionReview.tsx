"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Route } from "next";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { requestApi } from "@/shared/api/client";
import type { components } from "@/shared/api/generated/openapi";
import { salesHref } from "@/shared/config/routes";
import { salesQueryKeys } from "../../model/salesQueryKeys";

type Review = components["schemas"]["CollectedAuctionResultDetail"];
type Correction = components["schemas"]["CorrectCollectedAuctionResult"];
type Confirm = components["schemas"]["ConfirmCollectedAuctionResult"];

const matchingReasonLabels: Record<
  NonNullable<Review["matchingReason"]>,
  string
> = {
  UNIQUE_SPLIT: "여러 lot의 남은 수량을 합치면 결과 수량과 정확히 일치합니다.",
  COMMON_FEASIBLE_BATCH:
    "경매일 순으로 수량을 비교해 연결 가능한 lot를 추천했습니다.",
  UNIQUE_FAILED_CANDIDATE:
    "경매일 당시 잔량과 품종·등급이 맞는 유찰 후보입니다.",
  NO_CANDIDATES: "경매 회차와 품종·등급 조건에 맞는 lot가 없습니다.",
  INSUFFICIENT_QUANTITY:
    "후보 lot 한 건의 잔량으로 결과 전량을 연결하기 어렵습니다.",
  MULTIPLE_ALLOCATIONS:
    "가능한 배분이 여러 가지입니다. 연결할 lot를 확인해주세요.",
  SEARCH_LIMIT: "한 번에 비교할 자료가 많아 수동 검토가 필요합니다.",
  HISTORICAL_REVIEW: "당시 잔량으로 찾은 lot에 이후 경매 이력이 있습니다.",
  REVIEW_REQUIRED: "원문이나 정정값을 확인해주세요.",
};

const automaticReviewReasonLabels: Record<
  NonNullable<Review["automaticReviewReasons"]>[number],
  string
> = {
  WEAK_VARIETY_AND_GRADE:
    "원문의 품종과 등급만으로 추천 LOT를 확인하기 어렵습니다.",
  MEMO_CONFLICTS_WITH_PRINTED_VARIETY:
    "원문에 인쇄된 품종과 메모로 해석한 품종이 다릅니다.",
  INHERITED_MEMO: "이전 행의 메모를 적용했습니다.",
  MULTIPLE_LOTS: "결과 수량을 여러 LOT에 나눠야 합니다.",
  HISTORICAL_ALLOCATION: "기존 경매 이력을 확인해야 합니다.",
  EARLIER_RESULT_REQUIRES_REVIEW:
    "같은 LOT의 더 이른 경매 결과를 먼저 확인해주세요.",
};

const field = "min-w-0 rounded-md border border-[#dbe3d9] px-2 py-1.5 text-sm";
const action =
  "rounded-md border border-[#dbe3d9] px-3 py-1.5 text-sm font-semibold disabled:opacity-50";

export function CollectedAuctionReview({ resultId }: { resultId: number }) {
  const client = useQueryClient();
  const path = `/auction-results/${resultId}`;
  const queryKey = ["sales", "collected-auction-review", resultId];
  const review = useQuery({
    queryKey,
    queryFn: ({ signal }) => requestApi<Review>(path, { signal }),
    refetchInterval: 30_000,
  });

  function changed(value: Review) {
    client.setQueryData(queryKey, value);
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
  const confirmation = useMutation({
    mutationFn: (data: Confirm) =>
      requestApi<Review>(`${path}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      }),
    onSuccess: changed,
  });

  if (!review.data)
    return (
      <p role="status" className="mt-3 text-sm text-gray-600">
        {review.error?.message ?? "매칭 후보를 불러오는 중입니다."}
      </p>
    );

  return (
    <ReviewForm
      key={`${review.data.observationId}/${review.data.correctionId}/${review.data.status}`}
      review={review.data}
      error={correction.error?.message ?? confirmation.error?.message}
      pending={correction.isPending || confirmation.isPending}
      onCorrect={correction.mutate}
      onConfirm={confirmation.mutate}
    />
  );
}

function ReviewForm({
  review,
  error,
  pending,
  onCorrect,
  onConfirm,
}: {
  review: Review;
  error?: string;
  pending: boolean;
  onCorrect: (value: Correction) => void;
  onConfirm: (value: Confirm) => void;
}) {
  const [draftAllocations, setDraftAllocations] = useState<Record<
    number,
    number
  > | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const lotRows = review.candidates ?? [];
  const existing = review.allocations ?? [];
  const values = review.values;
  const suggested = Object.fromEntries(
    (review.suggested ?? []).flatMap(({ lotId, quantity }) =>
      lotId && quantity ? [[lotId, quantity]] : [],
    ),
  );
  const requested = draftAllocations ?? suggested;
  const allocated = Object.fromEntries(
    lotRows.flatMap(({ lotId, availableQuantity }) => {
      if (!lotId) return [];
      const quantity = requested[lotId];
      return quantity > 0 && quantity <= (availableQuantity ?? 0)
        ? [[lotId, quantity]]
        : [];
    }),
  );
  const total = Object.values(allocated).reduce((sum, value) => sum + value, 0);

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

  function confirm() {
    if (!review.observationId) return;
    onConfirm({
      observationId: review.observationId,
      correctionId: review.correctionId,
      allocations: Object.entries(allocated)
        .filter(([, quantity]) => quantity > 0)
        .map(([lotId, quantity]) => ({ lotId: Number(lotId), quantity })),
    });
  }

  return (
    <section
      className="mt-4 space-y-3 border-t border-[#dbe3d9] pt-3"
      aria-label="lot 연결"
    >
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-semibold">lot 연결</h4>
        {review.correctable && (
          <button
            type="button"
            className={action}
            onClick={() => setCorrecting(!correcting)}
          >
            {correcting ? "정정 닫기" : "판독값 정정"}
          </button>
        )}
      </div>
      {review.comparison?.name && (
        <p className="text-sm text-gray-700">
          비교용 품종 {review.comparison.name}
          {review.comparison.normalizedGrade &&
            ` · 비교용 규격 ${review.comparison.normalizedGrade}`}
          {review.comparison.memo && ` · 비교용 메모 ${review.comparison.memo}`}
        </p>
      )}
      {review.comparison?.conflictingGrade && (
        <p className="text-sm text-amber-900">
          품명 코드와 등급·품질 표기를 확인해주세요.
        </p>
      )}
      {review.correctionReason && (
        <div className="space-y-1 text-sm text-gray-700">
          <p>최근 정정 · {review.correctionReason}</p>
          <p>
            정정값 {values?.quantity?.toLocaleString("ko-KR")}분{" · "}단가{" "}
            {values?.unitPrice == null
              ? "미확인"
              : `${values.unitPrice.toLocaleString("ko-KR")}원`}
            {" · "}판매금액 {values?.saleAmount?.toLocaleString("ko-KR")}원
          </p>
        </div>
      )}
      {review.appliedMemoSource?.inherited && (
        <p className="text-sm text-gray-600">
          메모 출처 · {review.appliedMemoSource.page}쪽{" "}
          {review.appliedMemoSource.table}번 표 {review.appliedMemoSource.row}행
        </p>
      )}
      {!!review.automaticReviewReasons?.length && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <p className="font-semibold">검토 필요</p>
          <ul className="list-disc pl-5">
            {review.automaticReviewReasons.map((reason) => (
              <li key={reason}>{automaticReviewReasonLabels[reason]}</li>
            ))}
          </ul>
        </div>
      )}
      {review.matchingReason && (
        <p role="status" className="text-sm text-gray-700">
          {matchingReasonLabels[review.matchingReason]}
          {review.historicalLotId && (
            <>
              {" "}
              <Link
                className="underline"
                href={
                  salesHref("auction", {
                    lotId: review.historicalLotId,
                  }) as Route
                }
              >
                LOT #{review.historicalLotId}
              </Link>
            </>
          )}
        </p>
      )}
      {review.status === "CORRECTION_REQUIRED" && (
        <p role="status" className="text-sm text-amber-900">
          확정 뒤 새 팩스 값이 들어왔습니다. 기존 배분과 최신 원문을
          확인해주세요.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-800">
          {error}
        </p>
      )}
      {correcting && (
        <form onSubmit={submitCorrection} className="grid gap-2 sm:grid-cols-2">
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
          <button type="submit" className={action} disabled={pending}>
            정정 저장
          </button>
        </form>
      )}
      {existing.length > 0 && (
        <ul className="space-y-1 text-sm">
          {existing.map(
            ({ lotId, quantity }) =>
              lotId && (
                <li key={lotId}>
                  <Link
                    className="underline"
                    href={salesHref("auction", { lotId }) as Route}
                  >
                    LOT #{lotId}
                  </Link>{" "}
                  · {quantity}분
                </li>
              ),
          )}
        </ul>
      )}
      {review.correctable &&
        !correcting &&
        (lotRows.length === 0 ? (
          <p role="status" className="text-sm text-gray-600">
            연결할 출하 lot 후보가 없습니다.
          </p>
        ) : (
          <>
            <ul className="divide-y divide-[#e7ebe5] text-sm">
              {lotRows.map(
                (lot) =>
                  lot.lotId && (
                    <li
                      key={lot.lotId}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <span>
                        <Link
                          className="underline"
                          href={
                            salesHref("auction", { lotId: lot.lotId }) as Route
                          }
                        >
                          LOT #{lot.lotId}
                        </Link>{" "}
                        · {lot.varietyName} · {lot.shipmentDate} · 가능{" "}
                        {lot.availableQuantity}분
                        {lot.grade && ` · 출하 규격 ${lot.grade}`}
                        {lot.normalizedGrade &&
                        lot.normalizedGrade !== lot.grade
                          ? ` · 비교용 ${lot.normalizedGrade}`
                          : ""}
                        {lot.auctionRound
                          ? ` · 출하 후 ${lot.auctionRound}회차`
                          : ""}
                        {lot.gradeMatches ? " · 등급 일치" : ""}
                      </span>
                      <label className="flex items-center gap-1">
                        배분
                        <input
                          aria-label={`LOT #${lot.lotId} 배분 수량`}
                          className={`${field} w-20`}
                          type="number"
                          min={0}
                          max={lot.availableQuantity}
                          value={allocated[lot.lotId] || ""}
                          onChange={(event) => {
                            const quantity = Number(event.target.value);
                            if (
                              lot.lotId &&
                              Number.isInteger(quantity) &&
                              quantity >= 0 &&
                              quantity <= (lot.availableQuantity ?? 0)
                            ) {
                              setDraftAllocations((old) => ({
                                ...(old ?? suggested),
                                [lot.lotId!]: quantity,
                              }));
                            }
                          }}
                        />
                        분
                      </label>
                    </li>
                  ),
              )}
            </ul>
            <div className="flex items-center justify-end gap-3 text-sm">
              <span>
                배분 {total} / {values?.quantity ?? "미확인"}분
              </span>
              <button
                type="button"
                className={`${action} bg-[#159447] text-white`}
                onClick={confirm}
                disabled={
                  pending || !review.confirmable || total !== values?.quantity
                }
              >
                연결 확정
              </button>
            </div>
          </>
        ))}
    </section>
  );
}
