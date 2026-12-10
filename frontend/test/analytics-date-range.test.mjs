import assert from "node:assert/strict";
import test from "node:test";
import {
  defaultAnalyticsDateRange,
  isWorkReviewDue,
  readAnalyticsDateRange,
} from "../src/features/analytics/lib/analyticsDateRange.ts";

const businessDate = "2026-07-29";

test("analytics date range keeps a valid URL range", () => {
  assert.deepEqual(
    readAnalyticsDateRange("2026-01-01", "2026-07-29", businessDate),
    {
      dateFrom: "2026-01-01",
      dateTo: "2026-07-29",
    },
  );
});

test("analytics date range rejects invalid and over-two-year ranges", () => {
  const defaults = defaultAnalyticsDateRange(businessDate);

  assert.deepEqual(
    readAnalyticsDateRange("2026-02-30", "2026-07-29", businessDate),
    defaults,
  );
  assert.deepEqual(
    readAnalyticsDateRange("2026-08-01", "2026-07-29", businessDate),
    defaults,
  );
  assert.deepEqual(
    readAnalyticsDateRange("2024-07-28", "2026-07-29", businessDate),
    defaults,
  );
});

test("work review is due 30 days before the farm business date", () => {
  assert.equal(isWorkReviewDue(null, "2026-03-31"), true);
  assert.equal(isWorkReviewDue("2026-03-01", "2026-03-31"), true);
  assert.equal(isWorkReviewDue("2026-03-02", "2026-03-31"), false);
  assert.equal(isWorkReviewDue("2026-02-28", "2026-03-30"), true);
  assert.equal(isWorkReviewDue("2026-03-01", "2026-03-30"), false);
});
