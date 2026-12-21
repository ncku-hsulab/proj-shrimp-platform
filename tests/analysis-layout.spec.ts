import { choose } from "./controls";
import { expect, test, type Page } from "@playwright/test";

async function singleScroll(page: Page) {
  expect(
    await page.locator(".analysis").evaluate((root) => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      nested: [...root.querySelectorAll("*")]
        .filter(
          (el) =>
            el.scrollHeight > el.clientHeight + 1 &&
            ["auto", "scroll"].includes(getComputedStyle(el).overflowY),
        )
        .map((el) => el.className),
    })),
  ).toEqual({ overflow: 0, nested: [] });
}

async function checkPinned(page: Page, selector: string) {
  await page.evaluate(() =>
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }),
  );
  await expect
    .poll(() =>
      page.evaluate((selector) => {
        const toolbar = document.querySelector(".analysis-toolbar")!;
        const bounds = toolbar.getBoundingClientRect();
        const column = document.querySelector(selector)!.getBoundingClientRect();
        return (
          scrollY > 0 &&
          Math.abs(bounds.top - parseFloat(getComputedStyle(toolbar).top)) < 1 &&
          Math.abs(bounds.bottom - column.top) < 1
        );
      }, selector),
    )
    .toBe(true);
  await expect(page.getByRole("heading", { name: "育成分析" })).toBeInViewport();
  await singleScroll(page);
}

for (const [site, width, mobile] of [
  ["annan", 1366, false],
  ["hualien", 320, true],
] as const) {
  test.describe(width + "px 育成分析", () => {
    test.use({ viewport: { width, height: 600 }, hasTouch: mobile, isMobile: mobile });
    test("捲到底仍可對照日期，巡池與試算都能查看指定池的趨勢", async ({ page }) => {
      await page.addInitScript((site) => sessionStorage.setItem("field.location", site), site);
      await page.goto("/analysis");
      const views = page.getByRole("group", { name: "分析檢視" });
      await expect(views).toHaveAttribute("data-indicator", "capsule");
      await views.getByRole("button", { name: "七日巡池" }).click();
      const last = page.locator("button.week-grid").last();
      const code = await last.locator("strong").innerText();
      await checkPinned(page, ".week-head");
      if (mobile) await last.tap();
      else await last.press("Enter");
      const pond = page.getByRole("combobox", { name: "育成池" });
      await expect(pond).toHaveAttribute("data-value", code);
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
      await singleScroll(page);

      const chart = page.getByRole("combobox", { name: "趨勢指標" });
      if (mobile) await chart.tap();
      else await chart.press("ArrowDown");
      const picker = page.getByRole("listbox", { name: "趨勢指標" });
      const water = picker.getByRole("option", { name: "水溫" });
      if (mobile) await water.tap();
      else await water.click();
      await expect(chart).toHaveAttribute("data-value", "temperature");
      await expect(picker).toHaveCount(0);

      if (mobile) await views.getByRole("button", { name: "進貨試算" }).tap();
      else await views.getByRole("button", { name: "池況趨勢" }).press("ArrowRight");
      const method = page.getByRole("button", { name: "試算依據" });
      await method.click();
      await expect(method).toHaveAttribute("aria-expanded", "true");
      await checkPinned(page, ".order-usage h2");
      const row = page.locator("button.analysis-detail").first();
      const next = await row.locator("b").innerText();
      await row.click();
      await expect(pond).toHaveAttribute("data-value", next);
      await expect(chart).toHaveAttribute("data-value", "temperature");
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
      await singleScroll(page);
    });
  });
}

test("家系優先，可用母蝦、池位與批次查找子代", async ({ page }) => {
  await page.goto("/analysis");
  const scope = page.getByRole("group", { name: "查找方式" });
  await expect(scope.getByRole("button", { name: "家系" })).toHaveAttribute("aria-pressed", "true");
  await scope.getByRole("button", { name: "母蝦" }).click();
  await expect(page.getByRole("combobox", { name: "選擇母蝦" })).toBeVisible();
  await page.getByRole("searchbox", { name: "搜尋子代" }).fill("NR2-3");
  const list = page.locator(".lineage-list");
  await list.locator("button[aria-expanded]").first().click();
  await list.locator(".disclosure-inner button").first().click();
  await expect(page.locator(".lineage-summary").first()).toContainText("g／尾");
  await page.getByRole("button", { name: "池位歷程" }).click();
  await expect(page.locator(".flow-stage")).toBeVisible();
});

test("日期軸可拖曳縮短，再回到完整秤重期間", async ({ page }) => {
  await page.goto("/analysis");
  const plot = page.locator(".lineage-chart");

  const brush = plot.locator(".date-brush");
  await expect(brush).toBeVisible();
  const start = plot.getByRole("button", { name: /圖表期間/ });
  const before = await start.textContent();
  const box = (await brush.boundingBox())!;
  await page.mouse.move(box.x + 3, box.y + 13);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.42, box.y + 13, { steps: 6 });
  await page.mouse.up();
  await expect(start).not.toHaveText(before!);
  await choose(plot.locator(".plot-inline .choice-trigger"), "0");
  await expect(start).toHaveText(before!);
});

test("家系圖以標籤區分批次與池位，範圍和家系細節可按需查閱", async ({ page }) => {
  await page.goto("/analysis");
  const plot = page.locator(".lineage-chart");
  await expect(plot.locator("h2").first()).toContainText("家系");
  const active = page.locator(".batch-stays").filter({ has: page.locator("[aria-pressed=true]") });
  await active.locator("[aria-expanded]").click();
  await active.locator(".batch-stays button").first().click();
  await page.getByRole("button", { name: "池位歷程" }).click();
  await expect(plot.locator(".flow-stage")).toBeVisible();
  await expect(plot.locator("h2").first()).toContainText("批次");
  await expect(plot.locator(".lineage-meta")).toContainText("池位");
  const scope = page.getByRole("button", { name: "秤重資料範圍" });
  await scope.click();
  await expect(page.getByRole("note", { name: "秤重資料範圍" })).toContainText("全場秤重");
  await page.keyboard.press("Escape");
  await expect(scope).toBeFocused();
  await plot.getByRole("button", { name: "批次均重計算方式" }).click();
  await expect(page.getByRole("note", { name: "批次均重計算方式" })).toContainText("母蝦眼標");
  await expect(page.getByRole("button", { name: "查核匯入來源" })).toHaveCount(0);
});

test("同批分池只顯示一個批次標題，搜尋與分類捲動後仍可使用", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 680 });
  await page.goto("/analysis");
  await choose(page.getByRole("combobox", { name: "選擇家系" }), "A17");
  const stays = page.locator(".batch-stays").first();
  await stays.locator("[aria-expanded]").click();
  const batch = stays.locator(".batch-stays");
  await expect(batch).toHaveCount(1);
  await expect(batch.locator("[aria-expanded]")).toHaveCount(0);
  await batch.locator("button").click();
  await page.getByRole("button", { name: "池位歷程" }).click();
  await expect(page.locator(".growth-tree>div>button")).toHaveCount(2);
  await expect(page.locator(".lineage-list h2")).toContainText("1");
  await choose(page.getByRole("combobox", { name: "選擇家系" }), "*");
  await checkPinned(page, ".lineage-tools");
  const find = page.getByRole("button", { name: "查找方式與搜尋" });
  await expect(find).toBeInViewport();
  await find.click();
  const sheet = page.getByRole("dialog", { name: "查找子代" });
  await sheet.getByRole("button", { name: "池位" }).click();
  await sheet.getByRole("searchbox", { name: "搜尋子代" }).fill("NR2-3");
  await sheet.getByRole("button", { name: "套用篩選" }).click();
  await expect(page.getByRole("combobox", { name: "選擇池位" })).toBeVisible();
  await expect(find).toHaveText("篩選 2");
});

test("同一日曆可編輯起訖日，取消時保留原區間", async ({ page }) => {
  await page.goto("/analysis");
  const trigger = page.getByRole("button", { name: /圖表期間/ });
  const before = await trigger.getAttribute("aria-label");
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "選擇日期區間" });
  await dialog.locator("[data-date]:enabled").nth(1).click();
  await expect(dialog.getByRole("button", { name: /迄日/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await dialog.getByRole("button", { name: "取消" }).click();
  await expect(trigger).toHaveAttribute("aria-label", before!);
  await trigger.click();
  await dialog.locator("[data-date]:enabled").nth(1).click();
  await dialog.getByRole("button", { name: "套用區間" }).click();
  await expect(trigger).not.toHaveAttribute("aria-label", before!);
});

test("同一家系先看當日跨池抽樣均重，能往返批次與總覽", async ({ page }) => {
  await page.route("**/api/v1/analysis/*", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    const day = "2026-01-10";
    const row = { family: "F", mother: "", source: "", genes: "" };
    data.lineages = [
      {
        ...row,
        id: "a",
        pond: "NR1-1",
        name: "A",
        points: [{ day, grams: 10, totalWeightG: 20, sampleCount: 2 }],
      },
      {
        ...row,
        id: "b",
        pond: "NR1-2",
        name: "B",
        points: [{ day, grams: 20, totalWeightG: 120, sampleCount: 6 }],
      },
    ];
    await route.fulfill({ response, json: data });
  });
  await page.goto("/analysis");
  const summary = page.locator(".lineage-summary");
  await expect(summary).toContainText("17.50");
  await expect(summary).toContainText("抽樣 8 尾");
  await page.getByRole("button", { name: "F 的批次" }).click();
  await page.getByRole("button", { name: "批次 A 整體均重" }).click();
  await expect(summary).toContainText("10.00");
  await page.getByRole("button", { name: "家系 F 整體均重" }).click();
  await expect(summary).toContainText("17.50");
  expect(
    await page.evaluate(() => document.documentElement.scrollHeight - innerHeight),
  ).toBeLessThanOrEqual(1);
});

test("長清單捲至末端可直接選取整批，展開池位不改變圖表", async ({ page }) => {
  await page.route("**/api/v1/analysis/*", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    data.lineages = Array.from({ length: 100 }, (_, i) =>
      [1, 2].map((n) => ({
        id: i + "-" + n,
        pond: "P" + n,
        name: "B" + i,
        family: "F" + i,
        mother: "",
        source: "",
        genes: "",
        points: [{ day: "2026-01-10", grams: i + n }],
      })),
    ).flat();
    await route.fulfill({ response, json: data });
  });
  await page.goto("/analysis");
  await page.getByRole("group", { name: "查找方式" }).getByRole("button", { name: "批次" }).click();
  const list = page.locator(".lineage-list");
  await expect(list.locator("h2")).toContainText("100");
  await expect(list.getByText(/顯示更多/)).toHaveCount(0);
  await list.locator(".growth-scroll").evaluate((el) => (el.scrollTop = el.scrollHeight));
  const last = list.getByRole("button", { name: "批次 B99 整體均重" });
  await last.click();
  await expect(page.locator(".lineage-summary")).toContainText("100.50");
  await expect(list.getByText("P1", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "池位歷程" }).click();
  await page
    .locator(".growth-tree")
    .getByRole("button", { name: /B99 P1/ })
    .click();
  await expect(page.locator(".lineage-summary")).toContainText("100.00");
  await last.click();
  await expect(page.locator(".lineage-summary")).toContainText("100.50");
  expect(await list.locator(".batch-stays").count()).toBeLessThan(40);
});

test("同家系分批再分池，點批次只合計該批，箭頭只展開", async ({ page }) => {
  await page.route("**/api/v1/analysis/*", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    const row = { family: "F", mother: "M", source: "", genes: "", name: "A" };
    data.lineages = [10, 20, 30].map((grams, i) => ({
      ...row,
      id: String(i),
      pond: "P" + i,
      ...(i === 2 ? { name: "B" } : {}),
      points: [{ day: "2026-01-10", grams }],
    }));
    await route.fulfill({ response, json: data });
  });
  await page.goto("/analysis");
  const summary = page.locator(".lineage-summary");
  await expect(summary).toContainText("20.00");
  await page.getByRole("button", { name: "F 的批次" }).click();
  const batch = page.getByRole("button", { name: "批次 A 整體均重" });
  await batch.click();
  await expect(summary).toContainText("15.00");
  await expect(page.locator(".lineage-list")).not.toContainText("P0");
  await page.getByRole("button", { name: "池位歷程" }).click();
  await page.locator(".growth-tree").getByRole("button", { name: /A P0/ }).click();
  await expect(summary).toContainText("10.00");
  await batch.click();
  await expect(summary).toContainText("15.00");
  await page.getByRole("button", { name: "家系 F 整體均重" }).click();
  await expect(summary).toContainText("20.00");
});

test("分性別批次只列一次，三組均重獨立，長圖可隨頁面捲動", async ({ page }) => {
  await page.setViewportSize({ width: 1220, height: 600 });
  await page.route("**/api/v1/analysis/*", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    data.lineages = Array.from({ length: 90 }, (_, i) => ({
      family: "F",
      mother: "M",
      genes: "",
      source: "",
      name: "B" + Math.floor(i / 3),
      id: String(i),
      pond: "P" + i,
      points: [
        { day: "2026-01-10", grams: [9, 12, 6][i % 3], sex: ["mixed", "female", "male"][i % 3] },
      ],
    }));
    await route.fulfill({ response, json: data });
  });
  await page.goto("/analysis");
  await page.getByRole("group", { name: "查找方式" }).getByRole("button", { name: "批次" }).click();
  const first = page.getByRole("button", { name: "批次 B0 整體均重", exact: true });
  await first.click();
  await expect(page.locator(".lineage-list .pond-code")).toHaveCount(0);
  await expect(page.locator(".lineage-summary dd")).toHaveText([
    "9.00 g／尾",
    "12.00 g／尾",
    "6.00 g／尾",
  ]);
  const left = page.locator(".growth-scroll"),
    right = page.locator(".lineage-chart");
  await left.evaluate((el) => (el.scrollTop = 420));
  expect(await right.evaluate((el) => el.scrollTop)).toBe(0);
  const before = await left.evaluate((el) => el.scrollTop);
  expect(before).toBeGreaterThan(0);
  await right.evaluate((el) => (el.scrollTop = el.scrollHeight));
  expect(await left.evaluate((el) => el.scrollTop)).toBe(before);
  expect(
    await page.evaluate(() => document.documentElement.scrollHeight - innerHeight),
  ).toBeLessThanOrEqual(1);
  await expect(page.locator(".trend-plot")).toBeInViewport({ ratio: 0.9 });
});
