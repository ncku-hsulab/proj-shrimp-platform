import { choose, pickDate, setClock, expectClock } from "./controls";
import { switchEast } from "./location";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { strFromU8, unzipSync } from "fflate";
import { readFile } from "node:fs/promises";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
function previousMonth() {
  const taipei = new Date(Date.now() + 8 * 3600000);
  const last = new Date(Date.UTC(taipei.getUTCFullYear(), taipei.getUTCMonth(), 0))
    .toISOString()
    .slice(0, 10);
  return { month: last.slice(0, 7), last, today: taipei.toISOString().slice(0, 10) };
}

test("安南跨午夜補登，按前一月作業日查原單、快取與更正入口", async ({ page }) => {
  const { month, last } = previousMonth();
  const loads: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname.endsWith("/events") && url.searchParams.get("kind") === "feed")
      loads.push(url.search);
  });
  await page.goto("/tasks/grow/feed");
  await button(page, "單池月曆").click();
  await pickDate(page.getByLabel("作業月份"), month);
  const day = page.locator('[data-day="' + last + '"]');
  await expect(day).toBeEnabled();
  await day.click();
  const count = page.locator(".calendar-detail .event-line");
  await expect(count).toHaveCount(1);
  expect(loads.length).toBe(1);
  await button(page, "新增餐次").click();
  const modal = page.getByRole("dialog").last();
  await expect(modal.locator(".time-trigger")).toHaveAttribute("data-value", "");
  await modal.getByLabel(/跨夜投餵/).check();
  await modal.locator(".time-trigger").click();
  await setClock(page, "00:00");
  await page.getByRole("button", { name: "完成", exact: true }).click();
  await expect(page.locator(".clock-reel")).toHaveCount(0);
  await modal.locator('[name="meal"]').fill("9");
  await modal.getByLabel("確認此餐停餌").check();
  await modal.getByRole("button", { name: "儲存紀錄" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(count).toHaveCount(2);
  await expect(page.locator(".calendar-detail")).toContainText("2 餐");
  await page.locator(".calendar-detail .event-line").filter({ hasText: /停餌/ }).click();
  await expect(modal.getByRole("button", { name: "更正紀錄" })).toBeVisible();
  await modal.getByRole("button", { name: "完成" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const before = loads.length;
  await page.locator('[data-day="' + month + '-02"]').click();
  await expect(count).toHaveCount(1);
  expect(loads.length).toBe(before);
  await page.goto("/reports");
  await choose(page.getByRole("combobox", { name: "其他水質指標" }), "ph");
  await expect(page.locator(".chart-controls .choice-trigger")).toHaveAttribute("data-value", "ph");
});

test("花蓮手機日總量避免重複，回查月結與 FCR，下載原始品項", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const { month } = previousMonth();
  await page.goto("/reports");
  await switchEast(page);
  await button(page, "切換報表條件").click();
  await choose(page.getByRole("combobox", { name: "池缸", exact: true }), "12E-1");
  await pickDate(page.getByLabel("報表月份"), month);
  await button(page, "切換報表條件").click();
  await button(page, "投餵").click();
  await page.locator('[data-day="' + month + '-25"]').click();
  await expect(page.locator(".calendar-detail .event-line")).toHaveCount(1);
  await expect(button(page, "補登日總量")).toHaveCount(0);
  await button(page, "趨勢").click();
  await expect(page.locator(".fcr-basis summary")).toBeVisible();
  await page.locator(".fcr-basis summary").click();
  await expect(page.locator(".fcr-compare")).toContainText("尾數推估日");
  await button(page, "匯出").click();
  const downloadPromise = page.waitForEvent("download");
  await button(page, "Excel").click();
  const download = await downloadPromise;
  const files = unzipSync(await readFile(await download.path()));
  const manifest = strFromU8(files["xl/workbook.xml"]!);
  for (const sheet of ["投料品項", "本池月結", "FCR 核對"]) expect(manifest).toContain(sheet);
  await download.delete();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(report.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  await button(page, "全場月結").click();
  await expect(page.getByLabel("月結月份")).toHaveAttribute("data-value", month);
  await page.getByRole("button", { name: /12E-1 .*核對 FCR/ }).click();
  await expect(page.locator(".fcr-compare").first()).toBeVisible();
});

test("由作業紀錄回看精確到秒，不能在歷史畫面新增", async ({ page }) => {
  await page.goto("/records");
  const first = page.locator(".log-row").first();
  const at = await first.locator("time").getAttribute("datetime");
  await first.click();
  await page.getByRole("button", { name: /回看 .* 的場況/ }).click();
  await page.locator(".moment-button").click();
  await expectClock(page, at!.slice(0, 19));
  await page.keyboard.press("Escape");
  await expect(page.locator(".plan-head h2")).toContainText(at!.slice(0, 19).replace("T", " "));
  await expect(button(page, "新增紀錄")).toHaveCount(0);
});
