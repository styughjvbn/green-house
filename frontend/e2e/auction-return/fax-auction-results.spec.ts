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
      resultId: 90,
      rowNumber: 1,
      unitPrice: 0,
      saleAmount: 0,
      memo: "3송이~",
      status: "MATCH_PENDING",
    },
    {
      ...baseRow,
      auctionNumber: "233-11",
      resultId: 91,
      pageNumber: 2,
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

  await page.route("**/api/auction-results/90", (route) =>
    route.fulfill({ json: { data: { status: "MATCH_PENDING" } } }),
  );
  await page.route("**/api/auction-results/91", (route) =>
    route.fulfill({ json: { data: { status: "REVIEW_REQUIRED" } } }),
  );
  await page.route("**/api/auction-results/91/source-image?page=2", (route) =>
    route.fulfill({
      status: 404,
      json: {
        error: {
          code: "NOT_FOUND",
          message: "팩스 원본 파일을 찾을 수 없습니다.",
          details: [],
        },
      },
    }),
  );
  await page.route("**/api/auction-results/90/source-image?**", (route) => {
    const requestedPage = Number(
      new URL(route.request().url()).searchParams.get("page"),
    );
    return route.fulfill({
      json: {
        data: {
          page: requestedPage,
          pageCount: 2,
          width: 1,
          height: 1,
          contentBase64:
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAOGq+uoAAAAASUVORK5CYII=",
        },
      },
    });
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

  const panel = page.getByRole("region", { name: "경매 결과 상세" });
  const zeroRow = panel.getByRole("row").filter({ hasText: "233-10" });
  await expect(
    panel.getByText("팩스 결과지 1건 · 경매 결과 2건"),
  ).toBeVisible();
  await expect(panel.getByRole("columnheader", { name: "품목" })).toBeVisible();
  await expect(panel.getByRole("columnheader", { name: "등급" })).toBeVisible();
  await expect(panel.getByRole("columnheader", { name: "단가" })).toBeVisible();
  await expect(panel.getByRole("columnheader", { name: "메모" })).toBeVisible();
  await expect(
    panel.getByRole("columnheader", { name: "판매금액" }),
  ).toHaveCount(0);
  await expect(
    zeroRow.getByRole("cell", { name: "0원", exact: true }),
  ).toBeVisible();
  await expect(
    zeroRow.getByRole("cell", { name: "3송이~", exact: true }),
  ).toBeVisible();
  await expect(zeroRow.getByText("매칭 대기", { exact: true })).toBeVisible();
  const reading = panel.getByRole("region", { name: "원본 판독 정보" });
  await expect(
    reading.locator("dd").filter({ hasText: /^0원$/ }),
  ).toBeVisible();

  const lotInfo = panel.getByRole("region", { name: "LOT 연결 정보" });
  const desktopReading = (await reading.boundingBox())!;
  const desktopLotInfo = (await lotInfo.boundingBox())!;
  expect(desktopReading.y).toBe(desktopLotInfo.y);
  expect(desktopReading.x + desktopReading.width).toBeLessThan(
    desktopLotInfo.x,
  );

  const sourceTrigger = panel.getByRole("button", { name: "원본 결과지" });
  await sourceTrigger.click();
  const source = page.getByRole("dialog", { name: "원본 결과지" });
  await expect(
    source.getByText("fixture-fax/fax.tif", { exact: true }),
  ).toBeVisible();
  await expect(
    source.getByRole("img", { name: "팩스 원본 1쪽" }),
  ).toBeVisible();
  await source.getByRole("button", { name: "다음 페이지" }).click();
  await expect(
    source.getByRole("img", { name: "팩스 원본 2쪽" }),
  ).toBeVisible();
  await expect(
    source.getByRole("button", { name: "다음 페이지" }),
  ).toBeDisabled();
  await source.getByText("OCR 원문", { exact: true }).click();
  await expect(source.getByText("233-11 · 2쪽 2행 · OCR v2")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sourceTrigger).toBeFocused();

  await panel.getByRole("button", { name: "검토 필요 1" }).click();
  await expect(zeroRow).toHaveCount(0);
  const unreadableRow = panel.getByRole("row").filter({ hasText: "233-11" });
  await expect(
    unreadableRow.getByRole("cell", { name: "판독 불가", exact: true }),
  ).toHaveCount(2);
  await unreadableRow.getByRole("button").click();
  await expect(
    panel.getByRole("heading", { name: "233-11 결과 상세" }),
  ).toBeVisible();
  await expect(reading.getByText("판독 불가", { exact: true })).toHaveCount(2);
  await sourceTrigger.click();
  await expect(source.getByRole("alert")).toHaveText(
    "팩스 원본 파일을 찾을 수 없습니다.",
  );
  await expect(source.getByText("233-11 · 2쪽 2행 · OCR v2")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(
    reading.getByText("fixture-fax/fax.tif", { exact: true }),
  ).toBeVisible();
  await expect(unreadableRow.getByRole("button")).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page.getByRole("textbox", { name: "경매번호" }).fill("233-10");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "233-10 결과 상세" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileReading = (await reading.boundingBox())!;
  const mobileLotInfo = (await lotInfo.boundingBox())!;
  expect(mobileReading.y + mobileReading.height).toBeLessThan(mobileLotInfo.y);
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

  await page.route("**/api/auction-lots/51/matching-context", (route) =>
    route.fulfill({
      json: {
        data: {
          referenceLotId: 51,
          referenceDate: "2026-06-20",
          market: "유통(양재)",
          auctionGroups: [
            {
              auctionDate: "2026-06-21",
              round: "233",
              results: [
                ...Array.from({ length: 26 }, (_, index) => ({
                  ...source,
                  resultId: 100 + index,
                  auctionNumber: `233-${100 + index}`,
                  item: "다른 품목",
                  state: "UNLINKED",
                })),
                {
                  ...source,
                  resultId: 42,
                  auctionNumber: "233-10",
                  item: "퍼플/02",
                  state: "UNLINKED",
                },
              ],
            },
          ],
        },
      },
    }),
  );

  await page.goto("/sales/auction-results");
  await page.getByRole("button", { name: /233-10.*상세 보기/ }).click();
  const resultDetail = page.getByRole("region", { name: "선택한 결과 행" });
  const detail = resultDetail.getByRole("region", { name: "LOT 연결 정보" });
  const collectedRow = page.getByRole("row").filter({ hasText: "233-10" });
  await expect(
    collectedRow.getByRole("cell", { name: "5,000원" }),
  ).toBeVisible();
  await expect(collectedRow.getByRole("cell", { name: "빈칸" })).toBeVisible();
  await expect(
    resultDetail.getByText("비교용 품종 퍼플 · 비교용 규격 2"),
  ).toBeVisible();
  await expect(
    resultDetail.getByText("결과 수량을 여러 LOT에 나눠야 합니다."),
  ).toBeVisible();

  const openMatching = detail.getByRole("button", {
    name: "LOT 매칭 화면 열기",
  });
  await openMatching.click();
  const matching = page.getByRole("dialog", { name: "경매 결과 대사" });
  await expect(
    matching.getByRole("rowheader", { name: "233-10 · 확인 중인 결과" }),
  ).toBeInViewport();
  await expect(
    matching.getByRole("checkbox", { name: "233-10 선택" }),
  ).not.toBeChecked();
  await matching.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(openMatching).toBeFocused();

  await resultDetail.getByRole("button", { name: "판독값 정정" }).click();
  await expect(resultDetail.getByRole("textbox", { name: "품명" })).toHaveValue(
    "퍼플/02",
  );
  await resultDetail.getByRole("button", { name: "정정 닫기" }).click();
  await resultDetail.getByText("후보 LOT 및 수량 배분 (2건)").click();
  const button = resultDetail.getByRole("button", { name: "연결 확정" });
  const firstQuantity = resultDetail.getByRole("spinbutton", {
    name: "LOT #51 배분 수량",
  });
  const secondQuantity = resultDetail.getByRole("spinbutton", {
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
  await expect(
    page.getByRole("button", { name: "경매 결과 대사", exact: true }),
  ).toHaveCount(0);
  const trigger = page.getByRole("button", { name: "경매 결과 입력" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "경매 결과 대사" });
  const manualTrigger = dialog.getByRole("button", { name: "직접 입력" });
  await manualTrigger.click();
  const manualForm = page.getByRole("dialog", { name: "경매 결과 입력" });
  await expect(manualForm.getByLabel("경매일")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(manualForm).toBeHidden();
  await expect(manualTrigger).toBeFocused();

  const right = dialog.getByRole("region", { name: "경매 결과 목록" });
  const left = dialog.getByRole("region", { name: "출하 LOT 목록" });
  await expect(left.getByText("전표 1건 · LOT 2개")).toBeVisible();
  await expect(right.getByText("경매 묶음 1개 · 결과 36행")).toBeVisible();
  const lotSearch = left.getByRole("searchbox", { name: "출하 LOT 검색" });
  await lotSearch.fill("단정학");
  await expect(left.getByText("전표 1건 · LOT 1개")).toBeVisible();
  await expect(right.getByText("경매 묶음 1개 · 결과 36행")).toBeVisible();
  await lotSearch.clear();
  const unlinkedOnly = right.getByRole("checkbox", { name: "미연결만" });
  await unlinkedOnly.check();
  await expect(right.getByText("경매 묶음 1개 · 결과 35행")).toBeVisible();
  await unlinkedOnly.uncheck();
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
  await expect(right.getByText("경매 묶음 1개 · 결과 36행")).toBeVisible();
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
