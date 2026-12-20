import { expect, test, type Page } from "@playwright/test";
import { pickDate } from "./controls";

function tab(page: Page, name: string) {
  return page.getByRole("group", { name: "池期檢視" }).getByRole("button", { name, exact: true });
}

test("整期投餵可直達月曆，切換檢視保留原單，列印包含全部檢視", async ({ page }) => {
  await page.setViewportSize({ width: 961, height: 540 });
  const loads: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (/\/api\/v1\/(pond|month|events)/.test(url.pathname)) loads.push(request.url());
  });
  await page.goto("/reports");
  const chart = page.locator(".report-trends .trend-plot");
  await expect(chart).toBeInViewport({ ratio: 0.95 });
  const initial = loads.length;
  expect(initial).toBeGreaterThan(0);
  await tab(page, "趨勢").press("ArrowRight");
  await expect(tab(page, "投餵")).toBeFocused();
  await expect(chart).toBeHidden();
  const prior = page.locator(".feeding-months button").nth(1);
  const chosen = await prior.locator("time").getAttribute("datetime");
  expect(loads.length).toBe(initial);
  await prior.click();
  await expect(page.getByLabel("報表月份")).toHaveAttribute("data-value", chosen!);
  const day = page.locator('.calendar-days button[data-state="complete"]').first();
  await day.click();
  await expect(page.locator(".calendar-detail .event-line").first()).toBeVisible();
  const loaded = loads.length;
  await tab(page, "秤重").click();
  await expect(page.getByRole("heading", { name: "秤重明細" })).toBeVisible();
  await expect(day).toBeHidden();
  await tab(page, "秤重").press("End");
  await expect(page.getByRole("heading", { name: "本期作業" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  await page.emulateMedia({ media: "print" });
  for (const name of ["養殖趨勢", "投料月曆", "秤重明細", "本期作業"]) {
    await expect(page.getByRole("heading", { name })).toBeVisible();
  }
  await expect(page.locator(".fcr-values")).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await expect(tab(page, "作業")).toHaveAttribute("aria-pressed", "true");
  await tab(page, "作業").press("Home");
  await expect(page.locator(".fcr-basis summary")).toBeVisible();
  await expect(page.locator(".fcr-values")).toBeHidden();
  await tab(page, "投餵").click();
  await expect(day).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".calendar-detail .event-line").first()).toBeVisible();
  expect(loads.length).toBe(loaded);
});

test("窄螢幕從空白月份回到整期，月記沿用池號與所選月份", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/reports");
  const filters = page.getByRole("button", { name: "切換報表條件" });
  await tab(page, "秤重").click();
  const weights = page.locator(".report-samples .scroll-table");
  await expect(weights).toBeVisible();
  expect(await weights.evaluate((box) => box.scrollWidth <= box.clientWidth)).toBe(true);
  await tab(page, "投餵").click();
  await filters.click();
  await pickDate(page.getByLabel("報表月份"), "2001-02");
  await filters.click();
  await page.getByRole("button", { name: "查看整期投餵" }).click();
  const prior = page.locator(".feeding-months button").nth(1);
  const selected = await prior.locator("time").getAttribute("datetime");
  await prior.click();
  await expect(page.getByRole("region", { name: "投料月曆" })).toBeVisible();
  await tab(page, "作業").click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("link", { name: "查看月記" }).click();
  await expect(page).toHaveURL("/notes");
  await expect(page.getByLabel("記事月份")).toHaveAttribute("data-value", selected!);
  await expect(page.getByRole("combobox", { name: "記事池位" })).toHaveAttribute(
    "data-value",
    "NR2-3",
  );
  await page.goBack();
  await expect(tab(page, "作業")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("報表月份")).toHaveAttribute("data-value", selected!);
});
