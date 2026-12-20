import { choose } from "./controls";
import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function sticky(page: Page) {
  await page.evaluate(() => window.scrollTo(0, 340));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect
    .poll(() =>
      page.locator(".report-scope").evaluate((el) => {
        const top = document.querySelector(".report-header")!.getBoundingClientRect().bottom;
        return Math.abs(el.getBoundingClientRect().top - top);
      }),
    )
    .toBeLessThan(2);
}

test("手機報表先顯示趨勢，捲動後仍可改場、池與月份，展開不重查", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const loads: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/v1/pond")) loads.push(r.url());
  });
  await page.goto("/reports");
  const toggle = button(page, "切換報表條件");
  const pond = page.getByRole("combobox", { name: "池缸", exact: true });
  const month = page.getByLabel("報表月份");
  await expect(toggle).toHaveAccessibleDescription(/安南試驗場.*NR2-3.*整期/);
  await expect(month).toBeHidden();
  await expect(page.locator(".report-trends .trend-plot")).toBeInViewport({ ratio: 0.6 });
  await button(page, "秤重").click();
  await page.setViewportSize({ width: 390, height: 630 });
  await expect(page.locator(".report-samples tbody")).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 340));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect(toggle).toBeInViewport({ ratio: 1 });
  await expect(button(page, "秤重")).toBeInViewport({ ratio: 1 });
  const site = page.getByRole("combobox", { name: "切換場域" });
  await choose(site, "hualien");
  await expect(page).toHaveURL("/reports");
  await expect(site).toHaveAttribute("data-value", "hualien");
  await expect(toggle).toHaveAccessibleDescription(/花蓮場.*整期/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await toggle.click();
  await choose(pond, "12E-1");
  await button(page, "本月").click();
  await expect(page.locator(".report-stats")).toContainText("飼料轉換率");
  const chosen = (await month.getAttribute("data-value"))!;
  await expect(toggle).toHaveAccessibleDescription(/花蓮場.*12E-1.*\d{4}-\d{2}/);
  await month.press("Escape");
  await expect(toggle).toBeFocused();
  await expect(pond).toBeHidden();
  const total = loads.length;
  expect(total).toBeGreaterThan(0);
  await toggle.click();
  await expect(month).toHaveAttribute("data-value", chosen);
  await expect(pond).toHaveAttribute("data-value", "12E-1");
  await toggle.click();
  await page.setViewportSize({ width: 1366, height: 870 });
  await expect(toggle).toBeHidden();
  await expect(month).toBeVisible();
  await expect(pond).toHaveAttribute("data-value", "12E-1");
  await button(page, "投餵").click();
  await expect(page.getByRole("region", { name: "投料月曆" })).toBeVisible();
  expect(loads.length).toBe(total);

  const day = page.locator(".calendar-days button:enabled").first();
  await day.click();
  await expect(day).toHaveAttribute("aria-pressed", "true");
  await button(page, "全場月結").click();
  await expect(page.locator(".month-table")).toBeVisible();
  await page.goBack();
  await expect(button(page, "投餵")).toHaveAttribute("aria-pressed", "true");
  await expect(day).toBeVisible();
  await expect(day).toHaveAttribute("aria-pressed", "true");
  expect(loads.length).toBe(total);
});

test("月結以鍵盤搜尋收合，橫向核對時保留池號，回到月結沿用查詢", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 710 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/month");
  const toggle = button(page, "切換月結條件");
  const search = page.getByRole("searchbox", { name: "搜尋池號、區域或批次" });
  const table = page.locator(".month-scroll");
  await expect(table).toBeInViewport();
  await expect(search).toBeHidden();
  await sticky(page);
  await toggle.click();
  const month = (await page.getByLabel("月結月份").getAttribute("data-value"))!;
  await search.fill("NR2");
  await search.press("Enter");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAccessibleDescription(/安南試驗場.*明細篩選.*NR2/);
  await expect(search).toBeHidden();
  await button(page, "尾數對帳").click();
  await table.evaluate((el) => {
    el.scrollLeft = el.scrollWidth;
  });
  const first = table.locator("tbody th").first();
  await expect(first).toBeInViewport();
  await expect(first).toContainText("NR2");
  await first.getByRole("button").click();
  await expect(button(page, "切換報表條件")).toHaveAccessibleDescription(/NR2-/);
  await expect(page.getByLabel("報表月份")).toHaveAttribute("data-value", month);
  await button(page, "全場月結").click();
  await expect(button(page, "尾數對帳")).toHaveAttribute("aria-pressed", "true");
  await expect(toggle).toHaveAccessibleDescription(/NR2/);
  await toggle.click();
  await expect(search).toHaveValue("NR2");
  await button(page, "清除篩選").click();
  await expect(search).toHaveValue("");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("逐尾實秤按月顯示，未量測的標記個體不納入", async ({ page }) => {
  await page.goto("/reports");
  await choose(page.getByRole("combobox", { name: "池缸", exact: true }), "M1");
  await button(page, "秤重").click();
  const report = page.getByRole("region", { name: "逐尾秤重月統計" });
  await expect(report).toBeVisible();
  const months = await report.locator(".individual-month").allTextContents();
  // The demo's three dated observations can span a month boundary.
  expect(months.reduce((sum, row) => sum + Number(/實秤 (\d+) 尾/.exec(row)?.[1]), 0)).toBe(3);
  await page.setViewportSize({ width: 320, height: 600 });
  expect(await report.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});
