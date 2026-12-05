import { expect, test } from "@playwright/test";

for (const proposedCount of [0, 1]) {
  test(`auto match refreshes the review count with ${proposedCount} automatic confirmations`, async ({
    page,
    context,
  }) => {
    await context.addCookies([
      {
        name: "JSESSIONID",
        value: "isolated-ui-fixture",
        url: "http://127.0.0.1:13100",
      },
    ]);
    let applied = false;
    let executions = 0;
    await page.route("**/api/auction-results/groups?**", (route) =>
      route.fulfill({
        json: {
          data: {
            items: [
              {
                auctionDate: "2026-06-21",
                market: "음성",
                resultCount: proposedCount + 1,
                pendingCount: applied ? 0 : proposedCount + 1,
                confirmedCount: applied ? proposedCount : 0,
                reviewCount: applied ? 1 : 0,
              },
            ],
            sourceConfigured: true,
            hasNext: false,
            totalElements: 1,
          },
        },
      }),
    );
    await page.route("**/api/auction-results/rows?**", (route) =>
      route.fulfill({
        json: { data: { items: [], sourceConfigured: true, hasNext: false } },
      }),
    );
    await page.route("**/api/auction-results/auto-match/preview", (route) =>
      route.fulfill({
        json: {
          data: {
            proposedCount,
            pendingCount: proposedCount + 1,
            reviewCount: 1,
            rulesVersion: 1,
          },
        },
      }),
    );
    await page.route(
      "**/api/auction-results/auto-match?rulesVersion=1",
      async (route) => {
        expect(route.request().method()).toBe("POST");
        executions++;
        applied = true;
        await route.fulfill({
          json: {
            data: {
              confirmedCount: proposedCount,
              remainingCount: 1,
              reviewCount: 1,
            },
          },
        });
      },
    );

    await page.goto("/sales/auction-results");
    const list = page.getByRole("region", { name: "경매 결과 목록" });
    const action = list.getByRole("button", { name: "자동 매칭" });
    await action.click();
    const dialog = page.getByRole("dialog", { name: "경매 결과 자동 매칭" });
    await dialog.getByRole("button", { name: "취소" }).click();
    expect(executions).toBe(0);
    await expect(action).toBeFocused();

    await action.click();
    await expect(
      dialog.getByText(
        `연결 예정 ${proposedCount}건 · 검토 필요 1건 · 미연결 전체 ${proposedCount + 1}건`,
      ),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "매칭 실행" }).click();
    await expect(dialog.getByRole("status")).toHaveText(
      `연결 완료 ${proposedCount}건 · 검토 필요 1건 · 미연결 1건`,
    );
    await dialog.getByRole("button", { name: "닫기" }).click();
    if (proposedCount > 0)
      await expect(
        page.getByRole("button", { name: "연결 완료 1" }),
      ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "검토 필요 1" }),
    ).toBeVisible();
    await expect(action).toBeFocused();
    expect(executions).toBe(1);
  });
}

test("collected results are visible without any lot and zero is distinct from unreadable", async ({
  page,
  context,
}) => {
  await context.addCookies([
    {
      name: "JSESSIONID",
      value: "isolated-ui-fixture",
      url: "http://127.0.0.1:13100",
    },
  ]);
  const groups = [
    {
      auctionDate: "2026-06-21",
      market: "음성",
      resultCount: 2,
      pendingCount: 1,
      reviewCount: 1,
    },
  ];
  const baseRow = {
    documentId: "fixture-fax",
    originalPath: "fixture-fax/fax.tif",
    version: 2,
    pageNumber: 1,
    itemName: "미니퍼플",
    memo: null,
    quantity: 15,
    reviewFields: [],
    checks: [],
  };
  const rows = [
    {
      ...baseRow,
      auctionNumber: "233-10",
      rowNumber: 1,
      unitPrice: 0,
      saleAmount: 0,
      memo: "3송이~",
      status: "MATCH_PENDING",
    },
    {
      ...baseRow,
      auctionNumber: "233-11",
      rowNumber: 2,
      saleAmount: null,
      status: "REVIEW_REQUIRED",
      reviewFields: ["saleAmount", "memo"],
    },
  ];
  const response = (items: object[]) => ({
    json: { data: { items, hasNext: false, sourceConfigured: true } },
  });

  await page.route("**/api/auction-results/groups?**", (route) =>
    route.fulfill({
      json: {
        data: { ...response(groups).json.data, totalElements: groups.length },
      },
    }),
  );
  await page.route("**/api/auction-results/rows?**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const number = params.get("auctionNumber");
    const status = params.get("status");
    return route.fulfill(
      response(
        rows.filter(
          (row) =>
            (!number || row.auctionNumber === number) &&
            (!status || row.status === status),
        ),
      ),
    );
  });

  await page.goto("/sales/auction-results");
  await expect(
    page.getByRole("link", { name: "경매 관리", exact: true }),
  ).toHaveAttribute("href", "/sales/auction");
  await expect(
    page.getByRole("link", { name: "경매 결과", exact: true }),
  ).toHaveAttribute("href", "/sales/auction-results");
  await expect(
    page.getByRole("heading", { name: "2026-06-21 · 음성" }),
  ).toBeVisible();
  const list = page.getByRole("region", { name: "경매 결과 목록" });
  await expect(list.getByText("총 1건")).toBeVisible();
  await expect(list.getByRole("button", { name: "목록 설정" })).toBeVisible();
  await expect(list.getByRole("checkbox", { name: "검토 필요만" })).toHaveCount(
    0,
  );
  await list.getByRole("button", { name: "필터 선택", exact: true }).click();
  const filter = list.getByRole("dialog", { name: "필터" });
  await filter.getByRole("checkbox", { name: "검토 필요만" }).check();
  await filter.getByRole("button", { name: "필터 적용" }).click();
  await expect(page).toHaveURL(/reviewOnly=true/);
  await expect(filter).toBeHidden();
  await list.getByRole("button", { name: "검토 필요만 조건 해제" }).click();
  await expect(page).not.toHaveURL(/reviewOnly=true/);

  const zeroRow = page.getByRole("row").filter({ hasText: "233-10" });
  await expect(page.getByRole("columnheader", { name: /^단가/ })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: /^메모/ })).toBeVisible();
  await expect(zeroRow.locator('[data-column-id="unitPrice"]')).toHaveText(
    "0원",
  );
  await expect(zeroRow.locator('[data-column-id="saleAmount"]')).toHaveText(
    "0원",
  );
  await expect(zeroRow.locator('[data-column-id="memo"]')).toHaveText("3송이~");
  await expect(zeroRow.getByText("매칭 대기", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "검토 필요 1" }).click();
  await expect(zeroRow).toHaveCount(0);
  const unreadableRow = page.getByRole("row").filter({ hasText: "233-11" });
  await expect(
    unreadableRow.locator('[data-column-id="unitPrice"]'),
  ).toHaveText("판독 불가");
  await expect(
    unreadableRow.locator('[data-column-id="saleAmount"]'),
  ).toHaveText("판독 불가");
  await expect(unreadableRow.locator('[data-column-id="memo"]')).toHaveText(
    "판독 불가",
  );
  await unreadableRow.getByRole("button").click();
  await expect(
    page.getByRole("heading", { name: "233-11 결과 상세" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("fixture-fax/fax.tif", { exact: true }),
  ).toBeVisible();

  await page.getByRole("textbox", { name: "경매번호" }).fill("233-10");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "233-10 결과 상세" }),
  ).toBeVisible();
});

test("reviewer can split a collected result and confirm the allocation", async ({
  page,
  context,
}) => {
  await context.addCookies([
    {
      name: "JSESSIONID",
      value: "isolated-ui-fixture",
      url: "http://127.0.0.1:13100",
    },
  ]);
  const group = {
    auctionDate: "2026-06-21",
    market: "유통(양재)",
    resultCount: 1,
    pendingCount: 0,
    reviewCount: 1,
    confirmedCount: 0,
  };
  const source = {
    itemName: "퍼플/02",
    quantity: 30,
    unitPrice: 5000,
    saleAmount: 150000,
  };
  const collected = {
    ...source,
    resultId: 42,
    documentId: "fixture-fax",
    originalPath: "fixture-fax/fax.tif",
    version: 2,
    pageNumber: 1,
    rowNumber: 1,
    auctionNumber: "233-10",
    status: "REVIEW_REQUIRED",
  };
  const allocations = [
    { lotId: 51, quantity: 15 },
    { lotId: 52, quantity: 15 },
  ];
  const review = {
    id: 42,
    observationId: 20,
    source,
    values: source,
    comparison: {
      name: "퍼플",
      flowers: { count: 2, unit: "송이", minimum: false },
      normalizedGrade: "2",
    },
    candidates: [
      { lotId: 51, varietyName: "미니퍼플", availableQuantity: 20 },
      { lotId: 52, varietyName: "미니퍼플", availableQuantity: 20 },
    ],
    suggested: allocations,
    allocations: [],
    status: "REVIEW_REQUIRED",
    matchingReason: "UNIQUE_SPLIT",
    automaticReviewReasons: ["MULTIPLE_LOTS"],
    correctable: true,
    confirmable: true,
  };
  const pageResult = (items: object[]) => ({
    json: { data: { items, hasNext: false, sourceConfigured: true } },
  });

  let confirmed = false;
  await page.route("**/api/auction-results/groups?**", (route) =>
    route.fulfill(
      pageResult([
        confirmed ? { ...group, reviewCount: 0, confirmedCount: 1 } : group,
      ]),
    ),
  );
  await page.route("**/api/auction-results/rows?**", (route) =>
    route.fulfill(
      pageResult([
        confirmed ? { ...collected, status: "CONFIRMED" } : collected,
      ]),
    ),
  );
  await page.route("**/api/auction-results/42", (route) =>
    route.fulfill({
      json: {
        data: confirmed
          ? {
              ...review,
              status: "CONFIRMED",
              matchingReason: null,
              automaticReviewReasons: [],
              allocations,
              correctable: false,
              confirmable: false,
            }
          : review,
      },
    }),
  );
  await page.route("**/api/auction-results/42/confirm", (route) => {
    expect(route.request().postDataJSON()).toEqual({
      observationId: 20,
      allocations,
    });
    confirmed = true;
    return route.fulfill({
      json: {
        data: {
          ...review,
          status: "CONFIRMED",
          automaticReviewReasons: [],
          allocations,
          correctable: false,
          confirmable: false,
        },
      },
    });
  });

  await page.goto("/sales/auction-results");
  await page.getByRole("button", { name: /233-10.*상세 보기/ }).click();
  const detail = page.getByRole("region", { name: "lot 연결" });
  const collectedRow = page.getByRole("row").filter({ hasText: "233-10" });
  await expect(collectedRow.locator('[data-column-id="unitPrice"]')).toHaveText(
    "5,000원",
  );
  await expect(collectedRow.locator('[data-column-id="memo"]')).toHaveText(
    "빈칸",
  );
  await expect(
    detail.getByText("비교용 품종 퍼플 · 비교용 규격 2"),
  ).toBeVisible();
  await expect(
    detail.getByText("결과 수량을 여러 LOT에 나눠야 합니다."),
  ).toBeVisible();
  const button = detail.getByRole("button", { name: "연결 확정" });
  const firstQuantity = detail.getByRole("spinbutton", {
    name: "LOT #51 배분 수량",
  });
  const secondQuantity = detail.getByRole("spinbutton", {
    name: "LOT #52 배분 수량",
  });
  await expect(firstQuantity).toHaveValue("15");
  await expect(secondQuantity).toHaveValue("15");
  await firstQuantity.fill("14");
  await expect(button).toBeDisabled();
  await firstQuantity.fill("15");
  await button.click();
  await expect(
    page.getByRole("row").getByText("연결 완료", { exact: true }),
  ).toBeVisible();
  await expect(detail.getByRole("link", { name: "LOT #51" })).toBeVisible();
  await expect(detail.getByRole("link", { name: "LOT #52" })).toBeVisible();
});

test("reconciles multiple results while retaining the reference and independent panes", async ({
  page,
  context,
}) => {
  await context.addCookies([
    {
      name: "JSESSIONID",
      value: "isolated-ui-fixture",
      url: "http://127.0.0.1:13100",
    },
  ]);
  const lots = [
    {
      lotId: 42,
      variety: "미니퍼플",
      genus: "카틀레야",
      grade: "2",
      shipped: 60,
      sold: 20,
      waiting: 40,
      status: "PARTIALLY_SOLD",
      selectable: true,
      firstAuctionDate: "2026-10-01",
      lastAuctionDate: "2026-10-31",
    },
    {
      lotId: 43,
      variety: "단정학",
      genus: "석곡",
      shipped: 60,
      sold: 0,
      waiting: 60,
      status: "WAITING",
      selectable: true,
      firstAuctionDate: "2026-10-01",
      lastAuctionDate: "2026-10-31",
    },
  ];
  const sourceRows = Array.from({ length: 36 }, (_, index) => ({
    resultId: index + 1,
    observationId: index + 100,
    auctionNumber: `244-${(index + 1) * 10}`,
    item: "기타란",
    memo: index === 1 ? "미니퍼플 2송이" : null,
    quantity: 20,
    unitPrice: 4000,
    saleAmount: 80000,
    state: index === 0 ? "LINKED" : "UNLINKED",
  }));
  let saved = false;
  await page.route("**/api/auction-lots/42/matching-context", (route) =>
    route.fulfill({
      json: {
        data: {
          referenceLotId: 42,
          referenceSlipId: 128,
          referenceDate: "2026-10-01",
          shipmentFrom: "2026-09-01",
          auctionTo: "2026-11-01",
          market: "음성",
          maxSelections: 50,
          shipmentGroups: [
            {
              shipmentId: 1,
              slipId: 128,
              shipmentDate: "2026-10-01",
              processedCount: 0,
              lots: saved
                ? [
                    lots[0],
                    {
                      ...lots[1],
                      sold: 40,
                      waiting: 20,
                      status: "PARTIALLY_SOLD",
                    },
                  ]
                : lots,
            },
          ],
          auctionGroups: [
            {
              auctionDate: "2026-10-07",
              round: "244",
              linkedCount: saved ? 3 : 1,
              results: sourceRows.map((row) =>
                saved && [2, 3].includes(row.resultId)
                  ? { ...row, state: "LINKED" }
                  : row,
              ),
            },
          ],
          connections: [
            { lotId: 42, collectedResultId: 1, quantity: 20 },
            ...(saved
              ? [
                  { lotId: 43, collectedResultId: 2, quantity: 20 },
                  { lotId: 43, collectedResultId: 3, quantity: 20 },
                ]
              : []),
          ],
        },
      },
    }),
  );
  await page.route(
    "**/api/auction-lots/42/matching-context/confirm",
    (route) => {
      expect(route.request().postDataJSON()).toEqual({
        lotId: 43,
        results: [
          { resultId: 2, observationId: 101 },
          { resultId: 3, observationId: 102 },
        ],
      });
      saved = true;
      return route.fulfill({ json: { data: { confirmedCount: 2 } } });
    },
  );

  await page.goto("/sales/auction?lotId=42");
  const trigger = page.getByRole("button", { name: "경매 결과 대사" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "경매 결과 대사" });
  const right = dialog.getByRole("region", { name: "경매 결과 목록" });
  const left = dialog.getByRole("region", { name: "출하 LOT 목록" });
  const leftScroll = left.locator("div.overflow-auto");
  const rightScroll = right.locator("div.overflow-auto");
  await expect(
    right
      .getByRole("row", { name: /244-20/ })
      .getByText("미니퍼플 2송이", { exact: true }),
  ).toBeVisible();
  await expect(dialog.locator('[data-connection="saved"]')).toHaveCount(1);
  await rightScroll.evaluate((node) => {
    node.scrollTop = 800;
  });
  await expect(dialog.locator('[data-connection="saved"]')).toHaveCount(0);
  await expect
    .poll(() => leftScroll.evaluate((node) => node.scrollTop))
    .toBe(0);
  await rightScroll.evaluate((node) => {
    node.scrollTop = 0;
  });
  await expect(dialog.locator('[data-connection="saved"]')).toHaveCount(1);

  await left.getByRole("button", { name: "LOT #43 선택" }).click();
  await right.getByRole("checkbox", { name: "244-20 선택" }).check();
  await right.getByRole("checkbox", { name: "244-30 선택" }).check();
  await expect(dialog.locator('[data-connection="draft"]')).toHaveCount(2);
  await right.getByRole("button", { name: /경매 #244/ }).click();
  await expect(dialog.locator('[data-connection="draft"]')).toHaveCount(0);
  await right.getByRole("button", { name: /경매 #244/ }).click();
  await expect(dialog.locator('[data-connection="draft"]')).toHaveCount(2);
  await expect(dialog.getByText("160,000원")).toBeVisible();

  await dialog.getByRole("button", { name: "2건 연결 확정" }).click();
  await expect(dialog.getByText("LOT #43에 2건을 연결했습니다.")).toBeVisible();
  await expect(
    right
      .getByRole("row")
      .filter({ hasText: "244-20" })
      .filter({ hasText: "#43" }),
  ).toBeVisible();
  await expect(dialog.locator('[data-connection="saved"]')).toHaveCount(3);
  await expect(dialog.getByText(/기준 전표 #128/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});
