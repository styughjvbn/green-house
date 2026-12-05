import type { components } from "@/shared/api/generated/openapi";

export type Group = components["schemas"]["FaxAuctionResultGroup"];
export type Result = components["schemas"]["FaxAuctionResultRow"];
type Status = NonNullable<Result["status"]>;
export type ResultFilter = Exclude<Status, "CORRECTION_REQUIRED"> | "";

export const statusLabels: Record<Status, string> = {
  MATCH_PENDING: "매칭 대기",
  REVIEW_REQUIRED: "검토 필요",
  CONFIRMED: "연결 완료",
  CORRECTION_REQUIRED: "정정 검토",
};

export const statusStyles: Record<Status, string> = {
  MATCH_PENDING: "text-muted-foreground",
  REVIEW_REQUIRED: "text-amber-800",
  CONFIRMED: "text-accent-foreground",
  CORRECTION_REQUIRED: "text-amber-800",
};

export function rowKey(row: Result) {
  return `${row.documentId}/${row.pageNumber}/${row.rowNumber}`;
}

export function label(value: string | null | undefined) {
  return value || "판독 불가";
}

export function numberLabel(value: number | null | undefined, unit: string) {
  return value == null
    ? "판독 불가"
    : `${value.toLocaleString("ko-KR")}${unit}`;
}

export function memoLabel(row: Result) {
  return row.memo?.trim()
    ? row.memo
    : row.reviewFields?.includes("memo")
      ? "판독 불가"
      : "빈칸";
}

export function gradeLabel(row: Result) {
  return row.grade || (row.reviewFields?.includes("grade") ? "판독 불가" : "–");
}
