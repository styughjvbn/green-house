import { expect, test, type BrowserContext, type Page } from "@playwright/test";

async function mockMatchingBatches(
  page: Page,
  entry: object,
  data: () => {
    shipmentGroups?: { shipmentDate: string; shipmentId: number }[];
    auctionGroups?: { auctionDate: string; round?: string }[];
    connections?: {
      shipmentDate: string;
      shipmentId: number;
      auctionDate: string;
      auctionRound?: string;
    }[];
  },
) {
  await page.route("**/api/auction-matching/entry?**", (route) =>
    route.fulfill({ json: { data: entry } }),
  );
  const lotKey = (row: { shipmentDate: string; shipmentId: number }) =>
    `${row.shipmentDate}/${String(row.shipmentId).padStart(19, "0")}`;
  const resultKey = (date: string, round?: string) => `${date}/${round ?? ""}`;
  for (const side of ["shipments", "results"] as const) {
    await page.route(`**/api/auction-matching/${side}?**`, (route) => {
      const params = new URL(route.request().url()).searchParams;
      const anchor = params.get("anchor")!;
      const direction = params.get("direction");
      const context = data();
      const keys =
        (side === "shipments"
          ? context.shipmentGroups?.map(lotKey)
          : context.auctionGroups?.map((group) =>
              resultKey(group.auctionDate, group.round),
            )
        )?.sort() ?? [];
      const cut = keys.findIndex((key) =>
        direction === "AFTER" ? key > anchor : key >= anchor,
      );
      const boundary = cut < 0 ? keys.length : cut;
      const start =
        direction === "BEFORE"
          ? Math.max(0, boundary - 10)
          : direction === "AFTER"
            ? boundary
            : Math.min(
                Math.max(0, boundary - 5),
                Math.max(0, keys.length - 10),
              );
      const selected = new Set(
        keys.slice(start, direction === "BEFORE" ? boundary : start + 10),
      );
      const groups =
        side === "shipments"
          ? {
              shipmentGroups: (context.shipmentGroups ?? []).filter((group) =>
                selected.has(lotKey(group)),
              ),
            }
          : {
              auctionGroups: (context.auctionGroups ?? [])
                .filter((group) =>
                  selected.has(resultKey(group.auctionDate, group.round)),
                )
                .sort((a, b) =>
                  resultKey(a.auctionDate, a.round).localeCompare(
                    resultKey(b.auctionDate, b.round),
                  ),
                ),
            };
      const connections = (context.connections ?? []).filter((edge) =>
        selected.has(
          side === "shipments"
            ? lotKey(edge)
            : resultKey(edge.auctionDate, edge.auctionRound),
        ),
      );
      return route.fulfill({
        json: {
          data: {
            ...groups,
            connections,
            hasPrevious: start > 0,
            hasNext: start + selected.size < keys.length,
          },
        },
      });
    });
  }
}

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
    await expect(action).toBeFocused();
    const resultTable = page.getByRole("region", { name: "수집된 결과 행" });
    await resultTable.getByRole("button", { name: "필터 선택" }).click();
    const status = resultTable.getByRole("combobox", { name: "연결 상태" });
    if (proposedCount > 0)
      await expect(
        status.getByRole("option", { name: "연결 완료 1" }),
      ).toHaveCount(1);
    await expect(
      status.getByRole("option", { name: "검토 필요 1" }),
    ).toHaveCount(1);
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
  await expect(panel.getByText("경매 결과 2건")).toBeVisible();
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

  const lotInfo = panel.getByRole("region", { name: "출하 품목 연결 정보" });
  const desktopReading = (await reading.boundingBox())!;
  const desktopLotInfo = (await lotInfo.boundingBox())!;
  expect(desktopReading.y).toBe(desktopLotInfo.y);
  expect(desktopReading.x + desktopReading.width).toBeLessThan(
    desktopLotInfo.x,
  );

  const sourceTrigger = panel.getByRole("button", { name: "원본 결과지" });
  await expect(
    panel
      .getByRole("region", { name: "수집된 결과 행" })
      .getByRole("button", { name: "원본 결과지" }),
  ).toHaveCount(0);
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

  const statusFilters = panel.getByRole("button", { name: /필터 선택/ });
  const tableTitle = panel.getByRole("heading", { name: "2026-06-21 · 음성" });
  const columnSettings = panel.getByRole("button", { name: "목록 설정" });
  const titleBox = (await tableTitle.boundingBox())!;
  const filterBox = (await statusFilters.boundingBox())!;
  const settingsBox = (await columnSettings.boundingBox())!;
  expect(titleBox.x + titleBox.width).toBeLessThan(filterBox.x);
  expect(filterBox.x + filterBox.width).toBeLessThan(settingsBox.x);
  expect(titleBox.y + titleBox.height / 2).toBe(
    filterBox.y + filterBox.height / 2,
  );
  expect(filterBox.y).toBe(settingsBox.y);
  const reviewBadge = panel.getByRole("button", {
    name: "검토 필요 조건 해제",
  });
  await statusFilters.click();
  const statusDialog = panel.getByRole("dialog", { name: "필터" });
  await statusDialog
    .getByRole("combobox", { name: "연결 상태" })
    .selectOption("REVIEW_REQUIRED");
  await expect(page).not.toHaveURL(/[?&]status=/);
  await statusDialog.getByRole("button", { name: "필터 적용" }).click();
  await expect(page).toHaveURL(/[?&]status=REVIEW_REQUIRED(?:&|$)/);
  await expect(statusFilters).toBeFocused();
  await expect(zeroRow).toHaveCount(0);
  await page.goBack();
  await expect(reviewBadge).toHaveCount(0);
  await expect(zeroRow).toBeVisible();
  await page.goForward();
  await expect(reviewBadge).toBeVisible();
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
  await expect(reviewBadge).toBeVisible();
  await expect(
    reading.getByText("fixture-fax/fax.tif", { exact: true }),
  ).toBeVisible();
  await expect(unreadableRow.getByRole("button")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await reviewBadge.click();
  await expect(page).not.toHaveURL(/[?&]status=/);
  await expect(zeroRow).toBeVisible();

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

for (const split of [false, true]) {
  test(
    split
      ? "multi-item allocation stays hidden"
      : "reviewer can confirm a collected result against one lot",
    async ({ page, context }) => {
      await verifyCollectedResultMatching(page, context, split);
    },
  );
}

async function verifyCollectedResultMatching(
  page: Page,
  context: BrowserContext,
  split: boolean,
) {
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
    auctionNumber: "233-10",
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
  const allocations = split
    ? [
        { lotId: 51, quantity: 15 },
        { lotId: 52, quantity: 15 },
      ]
    : [{ lotId: 51, quantity: 30 }];
  const review = {
    id: 42,
    observationId: 20,
    correctionId: 21,
    source,
    values: source,
    comparison: {
      name: "퍼플",
      flowers: { count: 2, unit: "송이", minimum: false },
      normalizedGrade: "2",
    },
    candidates: [
      {
        lotId: 51,
        varietyName: "미니퍼플",
        availableQuantity: split ? 20 : 30,
      },
      { lotId: 52, varietyName: "미니퍼플", availableQuantity: 20 },
    ],
    suggested: allocations,
    allocations: [],
    status: "REVIEW_REQUIRED",
    matchingReason: split ? "UNIQUE_SPLIT" : "COMMON_FEASIBLE_BATCH",
    automaticReviewReasons: split ? ["MULTIPLE_LOTS"] : [],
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
      correctionId: 21,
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
  await page.route("**/api/auction-results/100", (route) =>
    route.fulfill({
      json: {
        data: {
          ...review,
          id: 100,
          observationId: 1000,
          correctionId: undefined,
          suggested: [],
        },
      },
    }),
  );

  await mockMatchingBatches(
    page,
    { marketId: 3, date: "2026-06-21", market: "유통(양재)", resultId: 42 },
    () => ({
      shipmentGroups: Array.from({ length: 16 }, (_, index) => ({
        shipmentDate: `2026-06-${String(index + 1).padStart(2, "0")}`,
        shipmentId: index + 1,
        lots:
          index === 0
            ? [
                ...Array.from({ length: 26 }, (_, lot) => ({
                  lotId: 200 + lot,
                  variety: "다른 품종",
                })),
                {
                  lotId: 51,
                  variety: "미니퍼플",
                  selectable: true,
                  waiting: split ? 20 : 60,
                  firstAuctionDate: "2026-06-01",
                  lastAuctionDate: "2026-06-30",
                },
              ]
            : [{ lotId: 300 + index, variety: "다른 품종" }],
      })),
      auctionGroups: [
        {
          auctionDate: "2026-06-21",
          round: "233",
          results: [
            ...Array.from({ length: 26 }, (_, index) => ({
              ...source,
              resultId: 100 + index,
              observationId: 1000 + index,
              auctionNumber: `233-${100 + index}`,
              item: "다른 품목",
              state: "UNLINKED",
            })),
            {
              ...source,
              resultId: 42,
              observationId: 20,
              correctionId: 21,
              auctionNumber: "233-10",
              item: "퍼플/02",
              state: "UNLINKED",
            },
          ],
        },
      ],
    }),
  );
  await page.route("**/api/auction-matching/entry?lotId=51", (route) =>
    route.fulfill({
      json: {
        data: {
          marketId: 3,
          date: "2026-06-01",
          lotId: 51,
          groupKey: String(1).padStart(19, "0"),
        },
      },
    }),
  );

  await page.goto("/sales/auction-results");
  await page.getByRole("button", { name: /233-10.*상세 보기/ }).click();
  const resultDetail = page.getByRole("region", { name: "선택한 결과 행" });
  const detail = resultDetail.getByRole("region", {
    name: "출하 품목 연결 정보",
  });
  const collectedRow = page.getByRole("row").filter({ hasText: "233-10" });
  await expect(
    collectedRow.getByRole("cell", { name: "5,000원" }),
  ).toBeVisible();
  await expect(collectedRow.getByRole("cell", { name: "빈칸" })).toBeVisible();
  await expect(
    resultDetail.getByText("비교용 품종 퍼플 · 비교용 규격 2"),
  ).toBeVisible();
  if (split)
    await expect(
      resultDetail.getByText("결과 수량을 여러 출하 품목에 나눠야 합니다."),
    ).toBeVisible();

  const openMatching = detail.getByRole("button", {
    name: "출하 품목 매칭 화면 열기",
  });
  await openMatching.click();
  const matching = page.getByRole("dialog", { name: "경매 결과 대사" });
  const preferredLot = matching.getByRole("button", {
    name: "출하 품목 #51 선택",
  });
  await expect(preferredLot).toBeInViewport();
  await expect(preferredLot).toHaveAttribute("aria-pressed", "false");
  const legend = matching.getByRole("group", { name: "매칭 표시 범례" });
  await expect(legend.getByText("후보 품목")).toBeVisible();
  await expect(legend.getByText("추천 품목")).toBeVisible();
  const preferredLotRow = matching.getByRole("row", {
    name: /출하 품목 #51 선택/,
  });
  await expect(preferredLotRow).toHaveClass(/bg-violet-50/);
  await expect(preferredLotRow.getByText("추천", { exact: true })).toHaveCount(
    0,
  );
  await expect(preferredLot).toHaveAccessibleDescription("추천 품목");
  await expect(
    matching.getByRole("rowheader", { name: "233-10", exact: true }),
  ).toBeInViewport();
  const initialResult = matching.getByRole("checkbox", { name: "233-10 선택" });
  const initialResultRow = matching
    .getByRole("row")
    .filter({ has: page.getByRole("checkbox", { name: "233-10 선택" }) });
  const resultNumberCell = initialResultRow.getByRole("rowheader");
  await expect(initialResult).toBeChecked();
  await expect(resultNumberCell).toHaveCSS(
    "border-top-color",
    "rgb(21, 148, 71)",
  );
  await expect(resultNumberCell).toHaveCSS(
    "border-bottom-color",
    "rgb(21, 148, 71)",
  );
  await expect(resultNumberCell).toHaveCSS("border-bottom-width", "1px");
  await expect(initialResultRow.getByRole("cell").first()).toHaveCSS(
    "border-left-color",
    "rgb(21, 148, 71)",
  );
  await expect(initialResultRow.getByRole("cell").last()).toHaveCSS(
    "border-right-color",
    "rgb(21, 148, 71)",
  );
  await initialResult.uncheck();
  await expect(resultNumberCell).toHaveCSS(
    "border-bottom-color",
    "rgb(237, 240, 236)",
  );
  await initialResult.check();
  const lotSummary = matching.getByRole("region", { name: "연결할 출하 품목" });
  const resultSummary = matching.getByRole("region", {
    name: "연결할 경매 결과",
  });
  await expect(lotSummary.getByText("출하 품목을 선택하세요")).toBeVisible();
  await expect(resultSummary.getByText("233-10 · 30분")).toBeVisible();
  const closeMatching = matching
    .locator("header")
    .getByRole("button", { name: "닫기", exact: true });
  await closeMatching.click();
  await expect(openMatching).toBeFocused();

  await resultDetail.getByRole("button", { name: "판독값 정정" }).click();
  await expect(resultDetail.getByRole("textbox", { name: "품명" })).toHaveValue(
    "퍼플/02",
  );
  await resultDetail.getByRole("button", { name: "정정 닫기" }).click();
  await expect(resultDetail.getByText(/후보 품목 및 수량 배분/)).toHaveCount(0);
  await openMatching.click();
  const splitToggle = lotSummary.getByRole("button", {
    name: /여러 품목으로 나누기/,
  });
  const confirm = matching.getByRole("button", {
    name: "연결 확정",
    exact: true,
  });
  await expect(matching.getByRole("spinbutton")).toHaveCount(0);
  await expect(confirm).toBeDisabled();
  const footer = matching.locator('footer[aria-label="연결할 항목"]');
  const footerBeforeSelection = (await footer.boundingBox())!;
  await matching
    .getByRole("row", { name: /출하 품목 #51 선택/ })
    .getByText("미니퍼플")
    .click();
  await expect(preferredLot).toHaveAttribute("aria-pressed", "true");
  await expect(preferredLotRow).toHaveCSS(
    "background-color",
    "rgb(234, 247, 235)",
  );
  await expect(lotSummary.getByText("출하 품목 #51 · 미니퍼플")).toBeVisible();
  await expect(confirm).toHaveAccessibleDescription(
    "출하 품목 #51에 결과 1건 · 30분 연결",
  );
  const lotBox = (await lotSummary.boundingBox())!;
  const resultBox = (await resultSummary.boundingBox())!;
  const confirmBox = (await confirm.boundingBox())!;
  expect(lotBox.x + lotBox.width).toBeLessThan(resultBox.x);
  expect(resultBox.x + resultBox.width).toBeLessThan(confirmBox.x);

  await expect(splitToggle).toHaveCount(0);
  if (split) {
    await expect(confirm).toBeDisabled();
    const warning = matching.getByRole("alert");
    await expect(warning).toHaveText(
      "선택 수량이 출하 품목의 연결 가능 수량보다 10분 많습니다.",
    );
    await expect(matching.getByRole("status")).toHaveCount(0);
    const footerWithWarning = (await footer.boundingBox())!;
    const warningBox = (await warning.boundingBox())!;
    expect(footerWithWarning.y).toBe(footerBeforeSelection.y);
    expect(footerWithWarning.height).toBe(footerBeforeSelection.height);
    expect(warningBox.y + warningBox.height).toBeLessThan(footerWithWarning.y);
    await expect(
      page.getByRole("dialog", { name: "여러 품목으로 나누기" }),
    ).toHaveCount(0);
    await expect(resultSummary.getByText("233-10 · 30분")).toBeVisible();
    expect(confirmed).toBe(false);
    return;
  }
  const firstResult = matching.getByRole("checkbox", { name: "233-10 선택" });
  const otherResult = matching.getByRole("checkbox", {
    name: "233-100 선택",
  });
  await otherResult.check();
  await expect(resultSummary.getByText("결과 2건 · 60분")).toBeVisible();
  await expect(confirm).toHaveAccessibleDescription(
    "출하 품목 #51에 결과 2건 · 60분 연결",
  );
  await expect(confirm).toBeEnabled();
  await expect(splitToggle).toHaveCount(0);
  await firstResult.uncheck();
  await expect(otherResult).toBeChecked();
  await expect(confirm).toBeEnabled();
  await firstResult.check();
  await otherResult.uncheck();
  await confirm.click();
  await expect(matching.getByRole("status")).toContainText(
    "출하 품목 #51에 1건을 연결했습니다.",
  );
  await matching.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(
    page.getByRole("row").getByText("연결 완료", { exact: true }),
  ).toBeVisible();
  await expect(
    detail.getByRole("link", { name: "출하 품목 #51" }),
  ).toBeVisible();
}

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
  const initiallyLinked = [1, 29, 55];
  const sourceRows = Array.from({ length: 56 }, (_, index) => ({
    resultId: index + 1,
    observationId: index + 100,
    auctionNumber: `244-${(index + 1) * 10}`,
    item: "기타란",
    memo: index === 1 ? "미니퍼플 2송이" : null,
    quantity: 20,
    unitPrice: 4000,
    saleAmount: 80000,
    state: initiallyLinked.includes(index + 1) ? "LINKED" : "UNLINKED",
  }));
  let saved = false;
  await mockMatchingBatches(
    page,
    {
      marketId: 4,
      date: "2026-10-01",
      market: "음성",
      lotId: 42,
      slipId: 128,
      groupKey: "0000000000000000001",
    },
    () => ({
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
        {
          shipmentId: 2,
          slipId: 129,
          shipmentDate: "2026-10-02",
          lots: Array.from({ length: 36 }, (_, index) => ({
            ...lots[1],
            lotId: 100 + index,
            variety: "테스트 품종",
          })),
        },
      ],
      auctionGroups: [
        ...(saved
          ? Array.from({ length: 10 }, (_, index) => ({
              auctionDate: `2026-10-${String(8 + index).padStart(2, "0")}`,
              round: `245${index}`,
              results: [
                {
                  ...sourceRows[8],
                  resultId: 200 + index,
                  auctionNumber: `245${index}-10`,
                },
              ],
            }))
          : []),
        ...(saved
          ? [
              {
                auctionDate: "2026-10-27",
                round: "250",
                linkedCount: 1,
                results: [
                  {
                    ...sourceRows[0],
                    resultId: 57,
                    auctionNumber: "250-10",
                    state: "LINKED",
                  },
                ],
              },
            ]
          : []),
        {
          auctionDate: "2026-10-07",
          round: "244",
          linkedCount: saved ? 5 : 3,
          results: sourceRows.map((row) =>
            saved && [2, 3].includes(row.resultId)
              ? { ...row, state: "LINKED" }
              : row,
          ),
        },
      ],
      connections: [
        ...initiallyLinked.map((id) => ({
          lotId: 42,
          resultId: id,
          shipmentId: 1,
          shipmentDate: "2026-10-01",
          auctionDate: "2026-10-07",
          auctionRound: "244",
          quantity: 20,
        })),
        ...(saved
          ? [
              {
                lotId: 43,
                resultId: 57,
                quantity: 20,
                shipmentId: 1,
                shipmentDate: "2026-10-01",
                auctionDate: "2026-10-27",
                auctionRound: "250",
              },
              {
                lotId: 43,
                resultId: 2,
                quantity: 20,
                shipmentId: 1,
                shipmentDate: "2026-10-01",
                auctionDate: "2026-10-07",
                auctionRound: "244",
              },
              {
                lotId: 43,
                resultId: 3,
                quantity: 20,
                shipmentId: 1,
                shipmentDate: "2026-10-01",
                auctionDate: "2026-10-07",
                auctionRound: "244",
              },
            ]
          : []),
      ],
    }),
  );
  await page.route("**/api/auction-matching/confirm", (route) => {
    expect(route.request().postDataJSON()).toEqual({
      lotId: 43,
      results: [
        { resultId: 2, observationId: 101 },
        { resultId: 3, observationId: 102 },
      ],
    });
    saved = true;
    return route.fulfill({ json: { data: { confirmedCount: 2 } } });
  });
  await page.route("**/api/auction-results/2", (route) =>
    route.fulfill({
      json: {
        data: {
          observationId: 101,
          values: { auctionNumber: "244-20", quantity: 20 },
          candidates: [
            { lotId: 42, availableQuantity: 10 },
            { lotId: 43, availableQuantity: 60 },
          ],
          confirmable: true,
        },
      },
    }),
  );

  await page.goto("/sales/auction?lotId=42");
  await expect(
    page.getByRole("button", { name: "경매 결과 대사", exact: true }),
  ).toHaveCount(0);
  const trigger = page.getByRole("button", { name: "경매 결과 입력" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "경매 결과 대사" });
  const left = dialog.getByRole("region", { name: "출하 품목 목록" });
  const footer = dialog.locator('footer[aria-label="연결할 항목"]');
  // TODO: 직접 입력은 이번 버전에서 의도적으로 막아 두었다. 진입 버튼을 복구하면 아래 검증을 다시 맞춘다.
  const manualTrigger = footer.getByRole("button", { name: "직접 입력" });
  await expect(left.getByRole("button", { name: "직접 입력" })).toHaveCount(0);
  await manualTrigger.click();
  const manualForm = page.getByRole("dialog", { name: "경매 결과 입력" });
  await expect(manualForm.getByLabel("경매일")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(manualForm).toBeHidden();
  await expect(manualTrigger).toBeFocused();

  const right = dialog.getByRole("region", { name: "경매 결과 목록" });
  await expect(
    left.getByRole("button", { name: "출하 품목 #42 선택" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(left.getByText("전표 2건 · 품목 38개")).toBeVisible();
  const initialShipment = left.getByRole("button", { name: /전표 #128/ });
  const otherShipment = left.getByRole("button", { name: /전표 #129/ });
  await expect(initialShipment).toContainText("선택");
  await expect(right.getByText("경매 묶음 1개 · 결과 56행")).toBeVisible();
  const lotSearch = left.getByRole("searchbox", { name: "출하 품목 검색" });
  await lotSearch.fill("단정학");
  await expect(left.getByText("전표 1건 · 품목 1개")).toBeVisible();
  await expect(right.getByText("경매 묶음 1개 · 결과 56행")).toBeVisible();
  await lotSearch.clear();
  const unlinkedOnly = right.getByRole("checkbox", { name: "미연결만" });
  await unlinkedOnly.check();
  await expect(right.getByText("경매 묶음 1개 · 결과 53행")).toBeVisible();
  await unlinkedOnly.uncheck();
  const leftScroll = left.locator("div.overflow-auto");
  const rightScroll = right.locator("div.overflow-auto");
  await expect(
    right
      .getByRole("row", { name: /244-20/ })
      .getByText("미니퍼플 2송이", { exact: true }),
  ).toBeVisible();
  const savedLines = dialog.locator(
    '[data-connection="saved"]:not([data-boundary])',
  );
  const lowerResults = right.getByRole("button", {
    name: /아래에 연결된 결과 2건/,
  });
  await expect(savedLines).toHaveCount(1);
  await expect(dialog.locator('[data-boundary="BELOW"]')).toHaveCount(1);
  await lowerResults.click();
  await expect(right.getByRole("row", { name: /244-290/ })).toBeInViewport();
  await expect(
    right.getByRole("button", { name: /아래에 연결된 결과 1건/ }),
  ).toBeVisible();
  const upperResults = right.getByRole("button", {
    name: /위에 연결된 결과 1건/,
  });
  await expect(upperResults).toBeVisible();
  await expect
    .poll(() => leftScroll.evaluate((node) => node.scrollTop))
    .toBe(0);
  await upperResults.click();
  await expect(upperResults).toBeHidden();
  await expect(savedLines).toHaveCount(1);

  await leftScroll.evaluate((node) => {
    node.scrollTop = 800;
  });
  const upperLots = left.getByRole("button", {
    name: /위에 연결된 출하 품목 1건/,
  });
  await expect(upperLots).toBeVisible();
  await expect(lowerResults).toBeHidden();
  await upperLots.click();
  await expect(upperLots).toBeHidden();
  await expect(savedLines).toHaveCount(1);
  await expect
    .poll(() => rightScroll.evaluate((node) => node.scrollTop))
    .toBe(0);

  await left.getByRole("button", { name: "출하 품목 #43 선택" }).click();
  await right.getByRole("checkbox", { name: "244-20 선택" }).check();
  const splitAllocation = dialog.getByRole("button", {
    name: "여러 품목으로 나누기",
  });
  await expect(splitAllocation).toHaveCount(0);
  const candidateLotRow = left.getByRole("row", { name: /출하 품목 #43 선택/ });
  await expect(candidateLotRow).toHaveCSS(
    "background-color",
    "rgb(234, 247, 235)",
  );
  const lotNumberCell = candidateLotRow.getByRole("rowheader");
  const interiorCell = candidateLotRow.getByRole("cell").first();
  const lastCell = candidateLotRow.getByRole("cell").last();
  await expect(interiorCell).toHaveCSS("border-top-color", "rgb(21, 148, 71)");
  await expect(interiorCell).toHaveCSS(
    "border-bottom-color",
    "rgb(21, 148, 71)",
  );
  await expect(interiorCell).toHaveCSS("border-top-width", "1px");
  await expect(interiorCell).toHaveCSS("border-bottom-width", "1px");
  await expect(lotNumberCell).toHaveCSS(
    "border-left-color",
    "rgb(21, 148, 71)",
  );
  await expect(lotNumberCell).toHaveCSS("border-left-width", "1px");
  await expect(lastCell).toHaveCSS("border-right-color", "rgb(21, 148, 71)");
  await expect(lastCell).toHaveCSS("border-right-width", "1px");
  await left.getByRole("button", { name: "출하 품목 #42 선택" }).click();
  await expect(candidateLotRow).toHaveClass(/bg-sky-50/);
  await expect(candidateLotRow.getByText("후보", { exact: true })).toHaveCount(
    0,
  );
  await left.getByRole("button", { name: "출하 품목 #43 선택" }).click();
  await right.getByRole("checkbox", { name: "244-30 선택" }).check();
  for (const resultNumber of ["244-20", "244-30"]) {
    const selectedResult = right.getByRole("row").filter({
      has: page.getByRole("checkbox", { name: `${resultNumber} 선택` }),
    });
    await expect(selectedResult.getByRole("rowheader")).toHaveCSS(
      "border-bottom-color",
      "rgb(21, 148, 71)",
    );
  }
  await expect(splitAllocation).toHaveCount(0);
  await left.getByRole("button", { name: "출하 품목 #100 선택" }).click();
  await expect(initialShipment).not.toContainText("선택");
  await expect(otherShipment).toContainText("선택");
  await expect(
    right.getByRole("checkbox", { name: "244-20 선택" }),
  ).toBeChecked();
  await left.getByRole("button", { name: "출하 품목 #43 선택" }).click();
  await expect(dialog.locator('[data-connection="draft"]')).toHaveCount(2);
  await right.getByRole("button", { name: /경매 #244/ }).click();
  await expect(dialog.locator('[data-connection="draft"]')).toHaveCount(0);
  await expect(right.getByText("경매 묶음 1개 · 결과 56행")).toBeVisible();
  await right.getByRole("button", { name: /경매 #244/ }).click();
  await expect(dialog.locator('[data-connection="draft"]')).toHaveCount(2);
  await expect(dialog.getByText("160,000원")).toBeVisible();
  await right.getByRole("button", { name: "244-10", exact: true }).click();
  await expect(
    right.getByRole("checkbox", { name: "244-20 선택" }),
  ).toBeChecked();
  await expect(
    right.getByRole("checkbox", { name: "244-30 선택" }),
  ).toBeChecked();

  const confirm = dialog.getByRole("button", {
    name: "연결 확정",
    exact: true,
  });
  await expect(confirm).toHaveAccessibleDescription(
    "출하 품목 #43에 결과 2건 · 40분 연결",
  );
  await confirm.click();
  await expect(
    dialog.getByText("출하 품목 #43에 2건을 연결했습니다."),
  ).toBeVisible();
  await expect(
    right
      .getByRole("row")
      .filter({ hasText: "244-20" })
      .filter({ hasText: "#43" }),
  ).toBeVisible();
  await expect(dialog.locator('[data-connection="saved"]')).toHaveCount(3);
  await expect(left.getByRole("button", { name: /전표 #128/ })).toBeVisible();
  const leftCount = left.getByText("전표 2건 · 품목 38개");
  await left.getByRole("button", { name: "출하 품목 #43 선택" }).click();
  await right
    .getByRole("button", { name: /다음 목록에 연결된 결과 1건/ })
    .click();
  await expect(
    right.getByRole("button", { name: "250-10", exact: true }),
  ).toBeInViewport();
  await expect(leftCount).toBeVisible();
  await right.getByRole("button", { name: "250-10", exact: true }).click();
  await left.getByRole("button", { name: /전표 #128/ }).click();
  await left
    .getByRole("button", { name: /접힌 묶음에 연결된 출하 품목 1건/ })
    .click();
  await expect(
    left.getByRole("button", { name: "출하 품목 #43 선택" }),
  ).toBeInViewport();
  await expect(right.getByText(/경매 묶음 10개/)).toBeVisible();
  await rightScroll.hover();
  await page.mouse.wheel(0, -2000);
  await expect(
    right.getByRole("button", { name: "250-10", exact: true }),
  ).toHaveCount(0);
  await expect(right.getByText(/경매 묶음 10개/)).toBeVisible();
  await expect(leftCount).toBeVisible();
  await page.mouse.wheel(0, 2000);
  await expect(
    right.getByRole("button", { name: "250-10", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("prefetches both sides and slides the ten-group window one group at a time", async ({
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
  const requests = new Set<string>();
  page.on("request", (request) => {
    const url = new URL(request.url());
    const direction = url.searchParams.get("direction");
    if (direction === "BEFORE" || direction === "AFTER")
      requests.add(`${url.pathname}:${direction}`);
  });
  const groups = Array.from({ length: 40 }, (_, index) => ({
    date: new Date(Date.UTC(2026, 9, index + 1)).toISOString().slice(0, 10),
    index,
  }));
  await mockMatchingBatches(
    page,
    {
      marketId: 4,
      market: "음성",
      date: "2026-10-20",
      lotId: 42,
      groupKey: String(119).padStart(19, "0"),
    },
    () => ({
      shipmentGroups: groups.map(({ date, index }) => ({
        shipmentDate: date,
        shipmentId: 100 + index,
        slipId: 300 + index,
        lots: [
          {
            lotId: index === 19 ? 42 : 500 + index,
            variety: "품종",
            waiting: 10,
            selectable: true,
          },
        ],
      })),
      auctionGroups: groups.map(({ date, index }) => ({
        auctionDate: date,
        round: String(100 + index),
        results: Array.from({ length: 3 }, (_, row) => ({
          resultId: index * 10 + row + 1,
          auctionNumber: `${100 + index}-${row + 1}`,
          quantity: 1,
          state: "UNLINKED",
        })),
      })),
    }),
  );

  await page.goto("/sales/auction?lotId=42");
  await page.getByRole("button", { name: "경매 결과 입력" }).click();
  const dialog = page.getByRole("dialog", { name: "경매 결과 대사" });
  const left = dialog.getByRole("region", { name: "출하 품목 목록" });
  const right = dialog.getByRole("region", { name: "경매 결과 목록" });
  await expect(
    dialog.getByRole("button", { name: /^(이전|다음) 묶음$/ }),
  ).toHaveCount(0);
  await expect(left.getByText("전표 10건 · 품목 10개")).toBeVisible();
  await expect(right.getByText("경매 묶음 10개 · 결과 30행")).toBeVisible();
  await expect.poll(() => requests.size).toBe(4);

  const rightGroups = right.getByRole("button", { name: /경매 #/ });
  const viewport = right.locator("div.overflow-auto");
  await expect(rightGroups.first()).toContainText("경매 #114");
  await expect(rightGroups.last()).toContainText("경매 #123");
  await expect(
    right.getByRole("button", { name: /경매 #119/ }),
  ).toBeInViewport();
  await expect
    .poll(() => viewport.evaluate((pane) => pane.scrollTop))
    .toBeGreaterThan(0);
  await viewport.evaluate((pane) => (pane.scrollTop = pane.scrollHeight));
  await expect(rightGroups.first()).toContainText("경매 #115");
  await expect(rightGroups.last()).toContainText("경매 #124");
  await expect(rightGroups).toHaveCount(10);
  await expect(left.getByRole("button", { name: /전표 #314/ })).toBeVisible();

  await viewport.evaluate((pane) => (pane.scrollTop = 0));
  await expect(rightGroups.first()).toContainText("경매 #114");
  await expect(rightGroups.last()).toContainText("경매 #123");
  await expect(rightGroups).toHaveCount(10);
});
