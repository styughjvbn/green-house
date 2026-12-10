import assert from "node:assert/strict";
import test from "node:test";
import { matchingSelectionMessage } from "../src/features/sales/lib/matchingSelectionMessage.ts";

test("confirmable or unchecked selections show no message", () => {
  assert.equal(matchingSelectionMessage(undefined), undefined);
  assert.equal(
    matchingSelectionMessage({ confirmable: true, issues: [] }),
    undefined,
  );
});

test("reading review shows the result number and the reading checks", () => {
  assert.equal(
    matchingSelectionMessage({
      confirmable: false,
      issues: [
        {
          resultId: 7,
          auctionNumber: "206-10",
          reason: "RESULT_READING_REVIEW",
          readingChecks: ["row_amount_mismatch", "quantity", "unknown_check"],
        },
      ],
    }),
    "206-10 · 원본 판독 확인: 수량 × 단가와 판매금액 불일치, 수량, unknown_check",
  );
});

test("quantity excess reports the exceeded amount and counts other issues", () => {
  assert.equal(
    matchingSelectionMessage({
      confirmable: false,
      quantity: 31,
      availableQuantity: 30,
      issues: [
        { reason: "QUANTITY_EXCEEDED" },
        { resultId: 8, reason: "RESULT_FAILED" },
      ],
    }),
    "연결 가능 수량 1분 초과 외 1건",
  );
});

test("lot level issues have no result prefix and missing numbers use the id", () => {
  assert.equal(
    matchingSelectionMessage({
      confirmable: false,
      issues: [{ reason: "LOT_NOT_SELECTABLE" }],
    }),
    "결과를 연결할 수 없는 출하 품목입니다",
  );
  assert.equal(
    matchingSelectionMessage({
      confirmable: false,
      issues: [{ resultId: 9, reason: "AUCTION_DATE_OUTSIDE_WINDOW" }],
    }),
    "#9 · 출하일 기준 연결 가능 기간 밖의 경매일입니다",
  );
});
