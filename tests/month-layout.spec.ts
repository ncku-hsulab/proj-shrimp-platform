import { expect, test, type Page } from "@playwright/test";

async function positions(page: Page) {
  return page.locator(".month-scroll").evaluate((viewport) => {
    const dock = document.querySelector<HTMLElement>(".month-dock")!;
    const table = viewport.querySelector("table")!;
    const row = table.tBodies[0].rows[0];
    const headings = dock.querySelectorAll(".month-columns button");
    const frame = viewport.getBoundingClientRect();
    const dockBox = dock.getBoundingClientRect();
    const bottom = dockBox.bottom;
    const rows = Array.from(table.tBodies[0].rows);
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      vertical: viewport.scrollHeight - viewport.clientHeight,
      columns: Math.max(
        ...Array.from(row.cells, (cell, i) =>
          Math.abs(cell.getBoundingClientRect().right - headings[i].getBoundingClientRect().right),
        ),
      ),
      frozen: Math.abs(row.cells[0].getBoundingClientRect().left - frame.left),
      splitColumns: Array.from(row.cells)
        .slice(1)
        .filter((cell) => {
          const { left, right } = cell.getBoundingClientRect();
          const pin = row.cells[0].getBoundingClientRect().right;
          return (
            (left < pin - 1 && right > pin + 1) ||
            (left < frame.right - 1 && right > frame.right + 1)
          );
        }).length,
      sticky: Math.abs(dockBox.top - parseFloat(getComputedStyle(dock).top)),
      first: frame.top - bottom,
      visible: rows.filter((item) => {
        const rect = item.getBoundingClientRect();
        return rect.top >= bottom - 1 && rect.bottom <= window.innerHeight;
      }).length,
    };
  });
}

test("月結頁只捲動文件，搜尋、排序與完整欄名保持可見", async ({ page }) => {
  await page.goto("/month");
  const search = page.getByRole("searchbox", { name: "搜尋池號、區域或批次" });
  await expect(page.locator(".month-scroll")).toBeVisible();
  await expect(search).toBeVisible();
  for (const [width, height] of [
    [1352, 657],
    [961, 698],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => scrollTo(0, 0));
    await expect.poll(async () => (await positions(page)).visible).toBeGreaterThanOrEqual(4);
    const layout = await positions(page);
    expect(layout.vertical).toBeLessThanOrEqual(1);
    expect(layout.overflow).toBe(0);
    expect(layout.columns).toBeLessThan(1);
    await page.evaluate(() => scrollTo(0, 830));
    await expect.poll(async () => (await positions(page)).sticky).toBeLessThan(2);
    await expect(search).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".month-sort")).toBeInViewport({ ratio: 1 });
  }
  await page.getByRole("button", { name: "實投 g", exact: true }).click();
  await expect(page.locator("thead th").nth(1)).not.toHaveAttribute("aria-sort", "none");
  await expect.poll(async () => (await positions(page)).first).toBeGreaterThanOrEqual(-1);
  await search.fill("NR2");
  await expect(page.locator(".month-table tbody th").first()).toContainText("NR2");
  await expect(search).toBeFocused();
  await page.getByRole("button", { name: "清除篩選" }).click();
  await expect(search).toHaveValue("");
  await page.evaluate(() => scrollTo(0, 0));
  const exportButton = page.getByRole("button", { name: "匯出", exact: true });
  await exportButton.click();
  await expect(page.getByRole("button", { name: "Excel", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "全場 CSV" })).toBeVisible();
  await expect(page.getByRole("button", { name: "全場 JSON" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(exportButton).toBeFocused();
  await expect(exportButton).toHaveAttribute("aria-expanded", "false");
});

test("切換月結項目的第一幀也不產生內層垂直捲軸", async ({ page }) => {
  await page.setViewportSize({ width: 1352, height: 657 });
  await page.goto("/month");
  await expect(page.locator(".month-scroll")).toBeVisible();
  // Hold the first frame. A fast machine may otherwise finish animating
  // before Playwright reads the scroll height.
  await page.addStyleTag({
    content: ".month-scroll, .month-scroll * { animation-play-state: paused !important; }",
  });
  for (const view of ["尾數對帳", "資料覆蓋", "投料與成長"]) {
    const button = page.getByRole("button", { name: view, exact: true });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    expect((await positions(page)).vertical, view).toBeLessThanOrEqual(1);
  }
});

test.describe("手機月結", () => {
  test.use({
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
    viewport: { width: 390, height: 844 },
  });
  test("橫向檢視時表頭與池號對齊，切換項目、展開 FCR 不超出頁面", async ({ page }) => {
    await page.goto("/month");
    const scroll = page.locator(".month-scroll");
    const check = page.locator(".month-check").first();
    const controls = page.getByRole("button", { name: "切換月結條件" });
    await expect(check).toBeVisible();
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 710 });
      await page.evaluate(() => scrollTo(0, 610));
      await expect.poll(async () => (await positions(page)).sticky).toBeLessThan(2);
      // Stop between metrics. Both rows and sticky headings must settle on
      // a whole column with the pond code still visible.
      await scroll.evaluate((el) => {
        el.scrollLeft = 161;
      });
      await expect.poll(() => scroll.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
      await expect.poll(async () => (await positions(page)).splitColumns).toBe(0);
      await expect.poll(async () => (await positions(page)).columns).toBeLessThan(1);
      await scroll.evaluate((el) => {
        el.scrollLeft = el.scrollWidth;
      });
      await expect.poll(async () => (await positions(page)).columns).toBeLessThan(1);
      const layout = await positions(page);
      expect(layout.overflow).toBe(0);
      expect(layout.vertical).toBeLessThanOrEqual(1);
      expect(layout.frozen).toBeLessThan(1);
      await expect(controls).toBeInViewport({ ratio: 1 });
      await page.evaluate(() => scrollTo(0, 0));
      await check.scrollIntoViewIfNeeded();
      await expect(check).toBeInViewport({ ratio: 1 });
      await check.tap();
      const detail = page.locator(".month-detail-inner").first();
      await expect(detail.locator(".fcr-compare")).toBeVisible();
      const box = (await detail.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      await check.tap();
      await page.getByRole("button", { name: "尾數對帳" }).tap();
      await expect(page.locator(".month-stock")).toBeVisible();
      expect(await scroll.evaluate((el) => el.scrollLeft)).toBe(0);
      await page.getByRole("button", { name: "投料與成長" }).tap();
      await expect(page.locator(".month-growth")).toBeVisible();
    }
    const formats = page.getByRole("button", { name: "匯出", exact: true });
    await formats.tap();
    const excel = page.getByRole("button", { name: "Excel", exact: true }).locator("span");
    await expect(excel).toBeVisible();
    expect((await excel.boundingBox())!.width).toBeGreaterThan(10);
    await formats.tap();
    await controls.tap();
    await expect(page.getByLabel("月結月份")).toBeVisible();
    for (const label of await page.locator(".month-toolbar button > span").all())
      expect(await label.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  });
});

test("多池同時展開後排序，缺秤、缺料仍各自接在原池期下方", async ({ page }) => {
  const gaps = [
    { pond: "NR1-3", reason: "前月或本月缺少有效秤重" },
    { pond: "NR1-2", reason: "兩次秤重間沒有實投量或停餌紀錄" },
  ];
  await page.route("**/api/v1/month/annan?*", async (route) => {
    const response = await route.fetch();
    const report: import("../apps/dashboard/src/api/types").MonthReport = await response.json();
    report.rows = gaps.map(({ pond, reason }) => ({
      ...report.rows.find((row) => row.pond === pond)!,
      fcr: undefined,
      fcrBasis: undefined,
      fcrStart: undefined,
      fcrEnd: undefined,
      fcrReason: reason,
    }));
    await route.fulfill({ response, json: report });
  });
  await page.goto("/month");
  const rows = page.locator(".month-table tbody tr[data-openable]");
  await expect(rows).toHaveCount(2);
  for (const row of await rows.all()) await row.locator(".month-check").click();
  const details = page.locator("tr[data-checked] + .month-detail");
  await expect(details).toHaveCount(2);
  const sort = page.locator(".month-columns button").first();
  for (const direction of ["asc", "desc"]) {
    await sort.click();
    await expect(sort).toHaveAttribute("data-sort", direction);
    await expect(rows.first()).toContainText(direction === "asc" ? "NR1-2" : "NR1-3");
    for (const { pond, reason } of gaps) {
      const row = rows.filter({ hasText: pond });
      const id = await row.locator(".month-check").getAttribute("aria-controls");
      const detail = page.locator(".month-detail-inner").filter({ hasText: reason });
      await expect(detail).toHaveAttribute("id", id!);
      await expect(detail).toBeVisible();
    }
  }
  const groups = () =>
    details.evaluateAll((items) =>
      items.map((detail) => {
        const parent = detail.previousElementSibling!;
        const end = getComputedStyle(detail.firstElementChild!);
        const start = getComputedStyle(parent.firstElementChild!);
        return {
          joined:
            Math.abs(parent.getBoundingClientRect().bottom - detail.getBoundingClientRect().top) <
            1,
          sameColor: start.backgroundColor === end.backgroundColor,
          separated: parseFloat(end.borderBottomWidth) > 0,
        };
      }),
    );
  await expect
    .poll(groups)
    .toEqual(gaps.map(() => ({ joined: true, sameColor: true, separated: true })));
});
