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
  memoLabel,
  numberLabel,
  statusLabels,
  statusStyles,
  type Result,
} from "./collectedAuctionDisplay";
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

const field = "min-w-0 rounded-md border border-input px-2 py-1.5 text-sm";
const link =
  "font-semibold text-accent-foreground underline-offset-4 hover:underline";
const reviewLabels: Record<string, string> = {
  sequenceNumber: "원본 순번",
  auctionNumber: "경매번호",
  itemName: "품종",
  grade: "등급",
  memo: "메모",
  quantity: "수량",
  unitPrice: "단가",
  saleAmount: "판매금액",
  numeric_value_missing_or_invalid: "수량·금액 판독 확인",
  row_amount_mismatch: "수량 × 단가와 판매금액 불일치",
  duplicate_auction_number: "같은 경매번호가 여러 원본에서 발견됨",
};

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
  const queryKey = ["sales", "collected-auction-review", resultId];
  const review = useQuery({
    queryKey,
    queryFn: ({ signal }) => requestApi<Review>(path, { signal }),
    enabled: resultId != null,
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

  return (
    <ReviewForm
      key={`${review.data?.observationId}/${review.data?.correctionId}/${review.data?.status}`}
      row={row}
      review={review.data}
      loading={resultId != null && review.isPending}
      error={
        review.error?.message ??
        correction.error?.message ??
        confirmation.error?.message
      }
      pending={correction.isPending || confirmation.isPending}
      onCorrect={correction.mutate}
      onConfirm={confirmation.mutate}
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
  onConfirm,
  onOpenMatching,
}: {
  row: Result;
  review?: Review;
  loading: boolean;
  error?: string;
  pending: boolean;
  onCorrect: (value: Correction) => void;
  onConfirm: (value: Confirm) => void;
  onOpenMatching: (trigger: HTMLButtonElement, preferredLotId?: number) => void;
}) {
  const [draftAllocations, setDraftAllocations] = useState<Record<
    number,
    number
  > | null>(null);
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
  const suggested = Object.fromEntries(
    recommended.flatMap(({ lotId, quantity }) =>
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
      className="border-border rounded-md border p-3"
      aria-label="선택한 결과 행"
    >
      <header className="border-border mb-2.5 flex min-h-8 flex-wrap items-center justify-between gap-2 border-b pb-2">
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

      <div className="@container">
        <div className="grid gap-3 @[28rem]:grid-cols-2">
          <OriginalReading row={row} review={review} />
          <section
            className="border-border flex min-w-0 flex-col gap-2 border-t pt-2.5 @[28rem]:border-t-0 @[28rem]:border-l @[28rem]:pt-0 @[28rem]:pl-3"
            aria-label="LOT 연결 정보"
          >
            <h4 className="text-xs font-semibold">LOT 연결 정보</h4>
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
                <DetailItem name="연결 LOT">
                  <ul className="space-y-1">
                    {existing.map(
                      ({ lotId, quantity }) =>
                        lotId != null && (
                          <li key={lotId}>
                            <LotLink id={lotId} /> ·{" "}
                            {numberLabel(quantity, "분")}
                          </li>
                        ),
                    )}
                  </ul>
                </DetailItem>
              ) : (
                primaryLotId != null && (
                  <DetailItem
                    name={recommended.length ? "추천 LOT" : "후보 LOT"}
                  >
                    <LotLink id={primaryLotId} />
                    {primaryCandidate?.varietyName &&
                      ` · ${primaryCandidate.varietyName}`}
                    {recommended.length > 1 &&
                      ` 외 ${recommended.length - 1}건`}
                    {primaryCandidate && (
                      <p className="text-muted-foreground mt-0.5">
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
              <p className="text-muted-foreground text-xs">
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
              <p role="status" className="text-muted-foreground text-xs">
                LOT 연결 정보를 불러오는 중입니다.
              </p>
            )}
            {review.correctable && !loading && !lotRows.length && (
              <p className="text-muted-foreground text-xs">
                연결할 출하 LOT 후보가 없습니다.
              </p>
            )}
            {error && (
              <p role="alert" className="text-destructive text-xs">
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
                  LOT 매칭 화면 열기
                </Button>
              </div>
            )}
          </section>
        </div>
      </div>

      {correcting && (
        <form
          onSubmit={submitCorrection}
          className="border-border mt-3 grid gap-2 border-t pt-3 sm:grid-cols-2"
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
      {review.correctable && !correcting && lotRows.length > 0 && (
        <details className="border-border mt-3 border-t pt-2 text-xs">
          <summary className="text-accent-foreground cursor-pointer font-semibold">
            후보 LOT 및 수량 배분 ({lotRows.length}건)
          </summary>
          <ul className="divide-border mt-1 divide-y">
            {lotRows.map(
              ({
                lotId,
                varietyName,
                shipmentDate,
                availableQuantity,
                grade,
                normalizedGrade,
                auctionRound,
                gradeMatches,
              }) =>
                lotId != null && (
                  <li
                    key={lotId}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <div>
                      <LotLink id={lotId} /> · {varietyName}
                      <p className="text-muted-foreground mt-0.5">
                        {shipmentDate && `${shipmentDate} 출하 · `}
                        연결 가능 {numberLabel(availableQuantity, "분")}
                        {grade && ` · 출하 규격 ${grade}`}
                        {normalizedGrade &&
                          normalizedGrade !== grade &&
                          ` · 비교용 ${normalizedGrade}`}
                        {auctionRound ? ` · 출하 후 ${auctionRound}회차` : ""}
                        {gradeMatches ? " · 등급 일치" : ""}
                      </p>
                    </div>
                    <label className="flex items-center gap-1">
                      배분
                      <input
                        aria-label={`LOT #${lotId} 배분 수량`}
                        className={`${field} w-20`}
                        type="number"
                        min={0}
                        max={availableQuantity}
                        value={allocated[lotId] || ""}
                        disabled={pending}
                        onChange={(event) => {
                          const quantity = Number(event.target.value);
                          if (
                            Number.isInteger(quantity) &&
                            quantity >= 0 &&
                            quantity <= (availableQuantity ?? 0)
                          ) {
                            setDraftAllocations((current) => ({
                              ...(current ?? suggested),
                              [lotId]: quantity,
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
          <div className="flex items-center justify-end gap-2">
            <span>
              배분 {total} / {numberLabel(values?.quantity, "분")}
            </span>
            <Button
              type="button"
              size="sm"
              onClick={confirm}
              disabled={
                pending || !review.confirmable || total !== values?.quantity
              }
            >
              연결 확정
            </Button>
          </div>
        </details>
      )}
    </section>
  );
}

function OriginalReading({ row, review }: { row: Result; review: Review }) {
  const checks = [
    ...new Set([...(row.reviewFields ?? []), ...(row.checks ?? [])]),
  ];
  const reasons = review.automaticReviewReasons ?? [];
  const comparison = review.comparison;
  const memoSource = review.appliedMemoSource;
  const correction = review.values;
  const hasWarning =
    checks.length > 0 ||
    reasons.length > 0 ||
    comparison?.conflictingGrade ||
    row.status === "CORRECTION_REQUIRED";

  return (
    <section className="min-w-0 space-y-2" aria-label="원본 판독 정보">
      <h4 className="text-xs font-semibold">원본 판독 정보</h4>
      <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
        <DetailItem name="원본 위치">
          {row.pageNumber}쪽 {row.rowNumber}행 · OCR v{row.version}
        </DetailItem>
        <DetailItem name="메모 원문">{memoLabel(row)}</DetailItem>
        <DetailItem name="판매금액">
          {numberLabel(row.saleAmount, "원")}
        </DetailItem>
        {row.shipmentDate && (
          <DetailItem name="출하일">{row.shipmentDate}</DetailItem>
        )}
        {row.quality && <DetailItem name="품질 원문">{row.quality}</DetailItem>}
        {row.marketOriginal && (
          <DetailItem name="경매장 원문">{row.marketOriginal}</DetailItem>
        )}
        {row.originalPath && (
          <DetailItem name="원본 파일">{row.originalPath}</DetailItem>
        )}
        {comparison?.name && (
          <DetailItem name="비교용 표기">
            비교용 품종 {comparison.name}
            {comparison.normalizedGrade &&
              ` · 비교용 규격 ${comparison.normalizedGrade}`}
            {comparison.memo && ` · 비교용 메모 ${comparison.memo}`}
          </DetailItem>
        )}
        {!comparison?.name &&
          row.effectiveItemName &&
          row.effectiveItemName !== row.itemName && (
            <DetailItem name="비교용 품종">{row.effectiveItemName}</DetailItem>
          )}
        {!comparison?.memo &&
          row.effectiveMemo &&
          row.effectiveMemo !== row.memo && (
            <DetailItem name="비교용 메모">{row.effectiveMemo}</DetailItem>
          )}
        {memoSource?.inherited && (
          <DetailItem name="메모 출처">
            {memoSource.page}쪽 {memoSource.table}번 표 {memoSource.row}행
          </DetailItem>
        )}
        {review.correctionReason && (
          <DetailItem name="최근 정정">
            {review.correctionReason}
            <p className="text-muted-foreground mt-0.5">
              정정값 {numberLabel(correction?.quantity, "분")} · 단가{" "}
              {numberLabel(correction?.unitPrice, "원")} · 판매금액{" "}
              {numberLabel(correction?.saleAmount, "원")}
            </p>
          </DetailItem>
        )}
      </dl>
      {hasWarning && (
        <div className="space-y-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-900">
          <p className="font-semibold">검토 필요</p>
          {checks.length > 0 && (
            <p>
              확인 항목 ·{" "}
              {checks.map((check) => reviewLabels[check] ?? check).join(", ")}
            </p>
          )}
          {reasons.map((reason) => (
            <p key={reason}>{automaticReviewReasonLabels[reason]}</p>
          ))}
          {comparison?.conflictingGrade && (
            <p>품명 코드와 등급·품질 표기를 확인해주세요.</p>
          )}
          {row.status === "CORRECTION_REQUIRED" && (
            <p>
              확정 뒤 새 팩스 값이 들어왔습니다. 기존 배분과 최신 원문을
              확인해주세요.
            </p>
          )}
        </div>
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
      LOT #{id}
    </Link>
  );
}
