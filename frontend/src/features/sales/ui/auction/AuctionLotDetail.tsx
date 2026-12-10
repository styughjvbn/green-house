import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, SlidersHorizontal } from "lucide-react";
import type { AuctionLot } from "@/entities/farm/types";
import type { AuctionResultFormPayload } from "../../api/types";
import {
  confirmAuctionFailure,
  dismissAuctionFailure,
} from "../../api/salesApi";
import { formatShortDate } from "@/shared/lib/dateFormat";
import { salesQueryKeys } from "../../model/salesQueryKeys";
import {
  auctionAttemptStatusLabel,
  followUpLabels,
} from "../../lib/auctionDisplay";
import {
  DetailCard,
  DetailActionButton,
  DetailEmpty,
  DetailHeader,
  DetailSummary,
} from "@/shared/ui/DetailCard";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/ui/primitives/dialog";
import { AuctionLotStatusBadge } from "@/features/sales/ui/common/SalesStatusBadge";
import { AuctionQuantityAdjustDialog } from "./AuctionQuantityAdjustDialog";
import { AuctionFollowUpPanel } from "./AuctionFollowUpPanel";
import { AuctionMatchingDialog } from "./auction-matching/AuctionMatchingDialog";

type InferredFailure = {
  lotId: number;
  lineId: number;
  auctionDate: string;
  quantity: number;
  confirmAllowed: boolean;
  cancelAllowed: boolean;
};

type FailureTarget = Pick<InferredFailure, "lotId" | "lineId">;

/** 열린 유찰 확인 대상은 ID만 보관하고, 표시 값은 항상 최신 lot 응답에서 읽는다. */
function findInferredFailure(
  lot: AuctionLot,
  target: FailureTarget | null,
): InferredFailure | null {
  if (target?.lotId !== lot.id) return null;
  for (const attempt of lot.attempts) {
    const line = attempt.resultLines.find(({ id }) => id === target.lineId);
    if (!line) continue;
    const confirmAllowed = line.failureConfirmationAllowed === true;
    const cancelAllowed = line.failureDismissalAllowed === true;
    if (!confirmAllowed && !cancelAllowed) return null;
    return {
      lotId: lot.id,
      lineId: line.id,
      auctionDate: attempt.auctionDate,
      quantity: line.quantity,
      confirmAllowed,
      cancelAllowed,
    };
  }
  return null;
}

type FailureDecision = {
  failure: InferredFailure;
  action: "confirm" | "cancel";
};

export function AuctionLotDetail({
  lot,
  loading,
  onAddResult,
  arrivalPage,
  onAdjust,
}: {
  lot: AuctionLot | null;
  loading: boolean;
  onAddResult: (
    lotId: number,
    payload: AuctionResultFormPayload,
  ) => Promise<void>;
  arrivalPage: number;
  onAdjust: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [showMatching, setShowMatching] = useState(false);
  const matchingTrigger = useRef<HTMLButtonElement>(null);
  const [showQuantityAdjustment, setShowQuantityAdjustment] = useState(false);
  const [failureTarget, setFailureTarget] = useState<FailureTarget | null>(
    null,
  );
  const failureTrigger = useRef<HTMLButtonElement>(null);
  const timelineHeading = useRef<HTMLHeadingElement>(null);
  const client = useQueryClient();
  const confirmation = useMutation({
    mutationFn: ({
      action,
      failure: { lotId, lineId, quantity },
    }: FailureDecision) =>
      action === "confirm"
        ? confirmAuctionFailure(lotId, lineId, { quantity })
        : dismissAuctionFailure(lotId, lineId, { quantity }),
    onSuccess: (updated) => {
      setFailureTarget(null);
      client.setQueryData(salesQueryKeys.auction.lot(updated.id), updated);
      void client.invalidateQueries({ queryKey: salesQueryKeys.auction.all });
      void client.invalidateQueries({
        queryKey: ["sales", "collected-auction-review"],
      });
      void client.invalidateQueries({
        queryKey: ["sales", "collected-auction-match-preview"],
      });
    },
    onError: (_, request) => {
      void client.invalidateQueries({
        queryKey: salesQueryKeys.auction.lot(request.failure.lotId),
      });
    },
  });

  if (!lot) {
    return <DetailEmpty>조회할 출하 품목을 선택하세요.</DetailEmpty>;
  }

  const currentLot = lot;
  const failure = findInferredFailure(currentLot, failureTarget);
  const soldResultLines = currentLot.attempts
    .flatMap((attempt) => attempt.resultLines)
    .filter((line) => line.amount > 0);
  const soldAmount = soldResultLines.reduce(
    (sum, line) => sum + line.amount,
    0,
  );
  const soldQuantity = soldResultLines.reduce(
    (sum, line) => sum + line.quantity,
    0,
  );
  const averageUnitPrice =
    soldQuantity > 0 ? Math.round(soldAmount / soldQuantity) : 0;

  return (
    <>
      <DetailCard>
        <DetailHeader
          eyebrow={`출하 품목 #${currentLot.id}`}
          eyebrowAside={
            <AuctionLotStatusBadge
              size="compact"
              status={currentLot.currentStatus}
            />
          }
          title={`${currentLot.varietyName} · ${currentLot.auctionMarket}`}
          summary={
            <DetailSummary
              align="left"
              items={[
                {
                  label: "출하",
                  value: `${currentLot.shippedQuantity.toLocaleString()}분`,
                },
                {
                  label: "낙찰",
                  value: `${currentLot.soldQuantity.toLocaleString()}분`,
                },
                {
                  label: "대기",
                  value: `${currentLot.waitingQuantity.toLocaleString()}분`,
                },
                {
                  label: "반환",
                  value: `${currentLot.returnedQuantity.toLocaleString()}분`,
                },
              ]}
            />
          }
          actions={
            <>
              <DetailActionButton
                icon={Plus}
                onClick={(event) => {
                  matchingTrigger.current = event.currentTarget;
                  setShowMatching(true);
                }}
              >
                경매 결과 입력
              </DetailActionButton>
              <DetailActionButton
                icon={SlidersHorizontal}
                disabled={
                  loading || currentLot.quantityAdjustmentAllowed !== true
                }
                onClick={() => setShowQuantityAdjustment(true)}
              >
                수량 보정
              </DetailActionButton>
            </>
          }
        />

        <AuctionFollowUpPanel lot={currentLot} arrivalPage={arrivalPage}>
          {({ openDecision, openReturn, decisionBlocked, selectedMethod }) => (
            <div className="grid gap-3 p-4">
              <div>
                <h3
                  ref={timelineHeading}
                  tabIndex={-1}
                  className="mb-2 text-sm font-bold"
                >
                  경매 진행 타임라인
                </h3>
                <ol className="space-y-2 border-l-2 border-[#dce9da] pl-4">
                  <TimelineItem
                    date={currentLot.shipmentDate}
                    title={`경매장 출하 ${currentLot.shippedQuantity.toLocaleString()}분`}
                    description={`${currentLot.boxes == null ? "상자 수 미지정" : `${currentLot.boxes.toLocaleString()}상자`} · 출하등급 ${currentLot.shipmentGrade || "미지정"}`}
                  />
                  {currentLot.attempts.map((attempt) => {
                    const attemptSoldQuantity = attempt.resultLines
                      .filter((line) => line.amount > 0)
                      .reduce((sum, line) => sum + line.quantity, 0);
                    const attemptTitle =
                      attempt.attemptStatus === "RETURN_INFERRED"
                        ? "반환 추정"
                        : `${attempt.attemptNo}차 경매 · ${auctionAttemptStatusLabel(attempt.attemptStatus)}`;

                    return (
                      <TimelineItem
                        key={attempt.id}
                        date={attempt.auctionDate}
                        alert={attempt.attemptStatus === "RETURN_INFERRED"}
                        title={
                          <span className="inline-flex items-center gap-2">
                            <span>{attemptTitle}</span>
                            {attemptSoldQuantity > 0 ? (
                              <span className="text-[11px] font-medium text-primary">
                                {attemptSoldQuantity.toLocaleString()}분 낙찰
                              </span>
                            ) : null}
                          </span>
                        }
                        actions={
                          currentLot.followUpAttemptId === attempt.id ? (
                            <>
                              {selectedMethod === "FARM_RETURN" ? (
                                <button
                                  type="button"
                                  className="rounded-md border border-[#b8d8be] bg-[#eef7ec] px-3 py-1 text-xs font-semibold text-[#246b38]"
                                  onClick={openReturn}
                                >
                                  농장 반환
                                </button>
                              ) : selectedMethod ? (
                                <span className="text-xs font-semibold text-[#5c6960]">
                                  {followUpLabels[selectedMethod]}
                                </span>
                              ) : null}
                              <button
                                type="button"
                                className="rounded-md border bg-white px-3 py-1 text-xs font-semibold disabled:opacity-50"
                                disabled={decisionBlocked}
                                onClick={openDecision}
                              >
                                유찰 처리
                              </button>
                            </>
                          ) : null
                        }
                        description={
                          <>
                            {attempt.resultLines.length > 0 ? (
                              <ul className="space-y-1">
                                {attempt.resultLines.map((line) => (
                                  <li
                                    key={line.id}
                                    className="flex flex-wrap items-center gap-2"
                                  >
                                    <span className="text-[#98a29a]">•</span>
                                    <span>
                                      {line.quantity.toLocaleString()}분 ·{" "}
                                      {line.amount > 0 ? (
                                        <>
                                          단가 {line.unitPrice.toLocaleString()}
                                          원 · 총액{" "}
                                          {line.amount.toLocaleString()}원
                                        </>
                                      ) : attempt.attemptStatus ===
                                        "RETURN_INFERRED" ? (
                                        "반환"
                                      ) : line.inferredFailure &&
                                        line.inferredFailureConfirmedAt ==
                                          null ? (
                                        "유찰 추정"
                                      ) : (
                                        "유찰"
                                      )}
                                    </span>
                                    {(line.failureConfirmationAllowed ||
                                      line.failureDismissalAllowed) && (
                                      <button
                                        type="button"
                                        className="rounded-md border border-[#b8d8be] bg-white px-2 py-1 text-xs font-semibold text-[#246b38]"
                                        onClick={(event) => {
                                          failureTrigger.current =
                                            event.currentTarget;
                                          confirmation.reset();
                                          setFailureTarget({
                                            lotId: currentLot.id,
                                            lineId: line.id,
                                          });
                                        }}
                                      >
                                        유찰 확인
                                      </button>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              attempt.failedReason || "결과 없음"
                            )}
                          </>
                        }
                      />
                    );
                  })}
                  {/* TODO: 내부 상태·수량 변경 이력의 표시 방식은 보류. 저장된 이력은 유지한다. */}
                </ol>
                <div className="mt-3 flex justify-end gap-8 border-t border-[#e5e9e3] pt-3">
                  <Money label="낙찰금액" value={soldAmount} />
                  <Money label="평균 단가" value={averageUnitPrice} />
                </div>
              </div>
            </div>
          )}
        </AuctionFollowUpPanel>
      </DetailCard>

      <Dialog
        open={failure !== null}
        onOpenChange={(open) => {
          if (!open && !confirmation.isPending) setFailureTarget(null);
        }}
      >
        {failure && (
          <DialogContent
            className="max-w-sm space-y-4 rounded-lg p-5"
            showCloseButton={false}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              const trigger = failureTrigger.current;
              (trigger?.isConnected
                ? trigger
                : timelineHeading.current
              )?.focus();
            }}
          >
            <DialogTitle className="text-lg font-bold">유찰 확인</DialogTitle>
            <DialogDescription className="text-sm text-[#435047]">
              {formatShortDate(failure.auctionDate)} 경매의 유찰 추정{" "}
              {failure.quantity.toLocaleString()}분을 확인해 주세요.
            </DialogDescription>
            <ul className="space-y-2 text-sm text-[#435047]">
              <li>
                <span className="font-semibold text-[#1f2a22]">
                  실제 유찰로 확인
                </span>{" "}
                · 이 수량이 실제로 유찰된 것으로 고정합니다.
              </li>
              <li>
                <span className="font-semibold text-[#1f2a22]">유찰 취소</span>{" "}
                · 이 경매에 내지 않았거나 유찰이 아니었다면 추정을 지웁니다.
                회차는 경매 이력에서 빠지고 이후 회차 번호가 당겨집니다.
              </li>
            </ul>
            {confirmation.error && (
              <p role="alert" className="text-sm text-red-700">
                {confirmation.error.message}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <DialogClose asChild>
                <button
                  type="button"
                  disabled={confirmation.isPending}
                  className="rounded-md border px-3 py-2 text-sm font-semibold disabled:opacity-50"
                >
                  닫기
                </button>
              </DialogClose>
              {failure.cancelAllowed && (
                <button
                  type="button"
                  disabled={confirmation.isPending}
                  className="rounded-md border border-[#d9b8b8] bg-white px-3 py-2 text-sm font-semibold text-[#9b2c2c] disabled:opacity-50"
                  onClick={() =>
                    confirmation.mutate({ failure, action: "cancel" })
                  }
                >
                  {confirmation.isPending &&
                  confirmation.variables?.action === "cancel"
                    ? "취소 중…"
                    : "유찰 취소"}
                </button>
              )}
              {failure.confirmAllowed && (
                <button
                  type="button"
                  disabled={confirmation.isPending}
                  className="rounded-md bg-[#246b38] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  onClick={() =>
                    confirmation.mutate({ failure, action: "confirm" })
                  }
                >
                  {confirmation.isPending &&
                  confirmation.variables?.action === "confirm"
                    ? "확인 중…"
                    : "실제 유찰로 확인"}
                </button>
              )}
            </div>
          </DialogContent>
        )}
      </Dialog>

      {showMatching && (
        <AuctionMatchingDialog
          entry={{ type: "lot", id: currentLot.id }}
          onClose={() => setShowMatching(false)}
          onRestoreFocus={() => matchingTrigger.current?.focus()}
          // 직접 입력은 이번 버전에서 의도적으로 막아 두었다. 복구 시 사용할 제출 경로만 연결해 둔다.
          onManualResult={onAddResult}
          loading={loading}
        />
      )}

      {showQuantityAdjustment &&
      currentLot.quantityAdjustmentAllowed === true ? (
        <AuctionQuantityAdjustDialog
          key={currentLot.id}
          lot={currentLot}
          loading={loading}
          onClose={() => setShowQuantityAdjustment(false)}
          onSubmit={onAdjust}
        />
      ) : null}
    </>
  );
}

function Money({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-24 text-right">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-base font-bold">{value.toLocaleString()}원</p>
    </div>
  );
}

function TimelineItem({
  date,
  title,
  description,
  alert = false,
  actions,
}: {
  date: string;
  title: ReactNode;
  description: ReactNode;
  alert?: boolean;
  actions?: ReactNode;
}) {
  return (
    <li
      className={`relative rounded-md border border-[#e5e9e3] px-3 py-2 before:absolute before:top-4 before:-left-[23px] before:h-2.5 before:w-2.5 before:rounded-full ${alert ? "before:bg-[#dc2626]" : "before:bg-primary"}`}
    >
      <div className="flex flex-wrap justify-between gap-2">
        <strong className="text-sm">{title}</strong>
        <time className="text-xs text-muted-foreground">
          {formatShortDate(date)}
        </time>
      </div>
      <div className="mt-1 text-xs text-[#5c6960]">{description}</div>
      {actions ? (
        <div className="mt-2 flex items-center justify-end gap-2">
          {actions}
        </div>
      ) : null}
    </li>
  );
}
