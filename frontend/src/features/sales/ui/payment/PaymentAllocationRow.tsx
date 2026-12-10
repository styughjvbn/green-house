"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PaginationControls } from "@/shared/ui/PaginationControls";
import {
  getAllocationReceipts,
  getAllocationReceipt,
  getAllocationTargets,
} from "../../api/salesApi";
import type { AllocationTargetType } from "../../api/types";
import { type AllocationDraft } from "../../lib/paymentAllocationPayload";
import { salesQueryKeys } from "../../model/salesQueryKeys";
import { Input } from "@/shared/ui/primitives/input";
import { NativeSelect } from "@/shared/ui/primitives/native-select";

export const typeLabel = (type: AllocationTargetType) =>
  type === "SALES_SLIP"
    ? "일반 판매 전표"
    : type === "AUCTION_PROCEEDS"
      ? "경매 대금"
      : type;

export function AllocationRow({
  partnerId,
  row,
  types,
  correcting,
  onChange,
}: {
  partnerId: number;
  row: AllocationDraft;
  types: AllocationTargetType[];
  correcting: boolean;
  onChange: (row: AllocationDraft) => void;
}) {
  const [sourcePage, setSourcePage] = useState(0);
  const [targetPage, setTargetPage] = useState(0);
  const [keyword, setKeyword] = useState("");
  const sources = useQuery({
    queryKey: salesQueryKeys.payments.allocationSources(partnerId, sourcePage),
    queryFn: ({ signal }) =>
      getAllocationReceipts(partnerId, sourcePage, signal),
  });
  const selectedSource = useQuery({
    queryKey: salesQueryKeys.payments.allocationReceipt(
      partnerId,
      Number(row.receiptId),
    ),
    queryFn: ({ signal }) =>
      getAllocationReceipt(partnerId, Number(row.receiptId), signal),
    enabled: !!row.receiptId,
  });
  const targets = useQuery({
    queryKey: salesQueryKeys.payments.allocationTargets(
      partnerId,
      row.targetType,
      keyword,
      targetPage,
    ),
    queryFn: ({ signal }) =>
      getAllocationTargets(
        partnerId,
        row.targetType as AllocationTargetType,
        keyword,
        targetPage,
        signal,
      ),
    enabled: !!row.targetType,
  });
  const options = sources.data?.content ?? [];
  const extra =
    selectedSource.data &&
    !options.some((item) => item.id === selectedSource.data.id)
      ? [selectedSource.data]
      : [];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <label className="block">
          배분할 수납
          <NativeSelect
            className="mt-1"
            required
            aria-label="배분할 수납"
            value={row.receiptId}
            onChange={(e) => onChange({ ...row, receiptId: e.target.value })}
          >
            <option value="">선택</option>
            {[...extra, ...options].map((item) => (
              <option
                key={item.id}
                value={item.id}
                disabled={
                  !(
                    item.allocationAllowed ||
                    (correcting && item.correctionAllowed)
                  )
                }
              >
                #{item.id} · 미배분 {item.availableAmount.toLocaleString()}원
              </option>
            ))}
          </NativeSelect>
        </label>
        {sources.isError && (
          <p role="alert">
            수납 조회 실패{" "}
            <button type="button" onClick={() => void sources.refetch()}>
              다시 조회
            </button>
          </p>
        )}
        {selectedSource.isError && <p role="alert">선택 수납 확인 실패</p>}
        <PaginationControls
          pageIndex={sourcePage}
          pageCount={sources.data?.totalPages ?? 0}
          onPageChange={setSourcePage}
        />
      </div>
      <label>
        대상 종류
        <NativeSelect
          className="mt-1"
          required
          aria-label="대상 종류"
          value={row.targetType}
          onChange={(e) => {
            setTargetPage(0);
            onChange({
              ...row,
              targetType: e.target.value as AllocationTargetType,
              targetId: "",
            });
          }}
        >
          <option value="">선택</option>
          {types.map((type) => (
            <option key={type} value={type}>
              {typeLabel(type)}
            </option>
          ))}
        </NativeSelect>
      </label>
      <div>
        <label className="block">
          대상 번호 검색
          <Input
            className="mt-1"
            value={keyword}
            onChange={(e) => {
              setKeyword(e.target.value);
              setTargetPage(0);
              onChange({ ...row, targetId: "" });
            }}
          />
        </label>
        <label className="block">
          배분 대상
          <NativeSelect
            className="mt-1"
            required
            aria-label="배분 대상"
            value={row.targetId}
            onChange={(e) => onChange({ ...row, targetId: e.target.value })}
          >
            <option value="">선택</option>
            {targets.data?.content.map((item) => (
              <option
                key={item.id}
                value={item.id}
                disabled={
                  !(correcting
                    ? item.correctionAllowed
                    : item.allocationAllowed)
                }
              >
                {item.sourceReference ?? `#${item.id}`} · 배분 가능{" "}
                {item.availableAmount == null
                  ? "미확인"
                  : `${item.availableAmount.toLocaleString()}원`}
                {item.reviewRequired ? " · 검토 필요" : ""}
              </option>
            ))}
          </NativeSelect>
        </label>
        {targets.isError && (
          <p role="alert">
            대상 조회 실패{" "}
            <button type="button" onClick={() => void targets.refetch()}>
              다시 조회
            </button>
          </p>
        )}
        <PaginationControls
          pageIndex={targetPage}
          pageCount={targets.data?.totalPages ?? 0}
          onPageChange={(next) => {
            setTargetPage(next);
            onChange({ ...row, targetId: "" });
          }}
        />
      </div>
      <label>
        배분액
        <Input
          className="mt-1"
          required
          type="number"
          min="1"
          max={Number.MAX_SAFE_INTEGER}
          step="1"
          value={row.amount}
          onChange={(e) => onChange({ ...row, amount: e.target.value })}
        />
      </label>
    </div>
  );
}
