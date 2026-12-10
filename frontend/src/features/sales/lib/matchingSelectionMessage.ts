import type { components } from "@/shared/api/generated/openapi";

type MatchingSelectionCheck = components["schemas"]["MatchingSelectionCheck"];
type Reason = NonNullable<
  components["schemas"]["MatchingSelectionIssue"]["reason"]
>;

const reasonLabels: Record<Reason, string> = {
  LOT_NOT_SELECTABLE: "결과를 연결할 수 없는 출하 품목입니다",
  RESULT_LINKED: "이미 연결된 결과입니다",
  RESULT_IDENTITY_CHANGED: "원본의 경매일·경매장·경매번호가 바뀌었습니다",
  RESULT_IDENTITY_MISSING: "경매일·경매번호·품종 판독 확인",
  RESULT_VALUES_UNREADABLE: "수량·금액 판독 확인",
  RESULT_READING_REVIEW: "원본 판독 확인",
  RESULT_GRADE_CONFLICT: "품명 코드와 등급·품질 표기를 확인해주세요",
  RESULT_FAILED: "유찰 결과는 후보 품목에 한 건씩 연결하세요",
  MARKET_MISMATCH: "출하 품목과 경매장이 다릅니다",
  AUCTION_DATE_OUTSIDE_WINDOW: "출하일 기준 연결 가능 기간 밖의 경매일입니다",
  PRINTED_SHIPMENT_DATE_BEFORE_LOT:
    "결과에 인쇄된 출하일이 품목 출하일보다 이릅니다",
  QUANTITY_EXCEEDED: "연결 가능 수량을 초과했습니다",
};

const readingCheckLabels: Record<string, string> = {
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

/** 백엔드가 판단한 연결 불가 사유를 대사 화면 하단 한 줄 문구로 바꾼다. */
export function matchingSelectionMessage(
  check: MatchingSelectionCheck | undefined,
): string | undefined {
  const issues = check?.issues ?? [];
  if (check?.confirmable || issues.length === 0) return undefined;
  const [first] = issues;
  const more = issues.length > 1 ? ` 외 ${issues.length - 1}건` : "";
  if (first.reason === "QUANTITY_EXCEEDED") {
    const excess = (check?.quantity ?? 0) - (check?.availableQuantity ?? 0);
    return `연결 가능 수량 ${excess.toLocaleString("ko-KR")}분 초과${more}`;
  }
  const subject =
    first.resultId == null
      ? ""
      : `${first.auctionNumber ?? `#${first.resultId}`} · `;
  const label = first.reason ? reasonLabels[first.reason] : "연결 조건 확인";
  const checks = [
    ...new Set(
      (first.readingChecks ?? []).map(
        (check) => readingCheckLabels[check] ?? check,
      ),
    ),
  ];
  return `${subject}${label}${checks.length ? `: ${checks.join(", ")}` : ""}${more}`;
}
