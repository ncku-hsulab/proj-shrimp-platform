import { switchEast, visit } from "./location";
import type { Page as EventPage } from "../apps/dashboard/src/api/types";
import { readFile } from "node:fs/promises";
import { test, expect, type Locator, type Page } from "@playwright/test";

const button = (where: Page | Locator, name: string) =>
  where.getByRole("button", { name, exact: true });
const rows = (page: Page) => page.locator("button.log-row");
const checkboxes = (page: Page) => page.locator(".log-item input[type=checkbox]");
const bar = (page: Page) => page.getByRole("group", { name: "所選作業" });

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((e) => e.message)).toEqual([]);
});

test("作業紀錄滑過與鍵盤聚焦共用右側預覽，釘選、關閉與完整原單互不干擾", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/events") calls.push(request.url());
  });
  await page.goto("/records");
  const list = rows(page);
  await expect(list.first()).toBeVisible();
  const names = await list.locator("strong").allTextContents();
  const index = names.findIndex((name) => name !== names[0]);
  expect(index).toBeGreaterThan(0);
  const preview = page.getByRole("complementary", { name: "作業預覽" });
  const before = calls.length;
  await list.nth(index).hover();
  await expect(preview.locator("h3")).toContainText(names[index]);
  await button(preview, "釘選預覽").click();
  await list.first().focus();
  await expect(preview.locator("h3")).toContainText(names[index]);
  await button(preview, "取消釘選").click();
  await list.first().focus();
  await expect(preview.locator("h3")).toContainText(names[0]);
  expect(calls).toHaveLength(before);
  await button(preview, "開啟完整紀錄").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await button(page.getByRole("dialog"), "完成").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await button(preview, "關閉預覽").click();
  await expect(preview).toHaveCount(0);
  await list.nth(index).hover();
  await expect(preview).toHaveCount(0);
  await button(page, "開啟預覽").click();
  await expect(preview).toBeVisible();
  await list.first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("跨虛擬分頁勾選、切頁返回與匯出所選，清除不改變搜尋結果", async ({ page }) => {
  let calls = 0;
  page.on("request", (request) => {
    const url = new URL(request.url());
    // The workflow page reads open lab samples on its own.
    if (url.pathname === "/api/v1/events" && !url.searchParams.has("awaitingResult")) calls++;
  });
  await page.goto("/records");
  const items = page.locator(".log-item");
  const win = page.locator(".log-window");
  await expect(items.first()).toBeVisible();
  const first = await items.first().getAttribute("data-event-id");
  const excluded = await items.nth(1).getAttribute("data-event-id");
  await expect(checkboxes(page).first()).toBeHidden();
  await button(page, "選取").click();
  await checkboxes(page).first().check();
  await expect(bar(page)).toContainText("已選 1 筆");
  const next = page.waitForResponse((r) => {
    const url = new URL(r.url());
    return url.pathname === "/api/v1/events" && url.searchParams.has("before");
  });
  await win.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  const nextPage: EventPage = await (await next).json();
  const second = nextPage.items[1].id;
  const target = page.locator('.log-item[data-event-id="' + second + '"] input');
  await target.check();
  await expect(target).toBeChecked();
  await expect(items.first()).not.toHaveAttribute("data-event-id", first!);
  await expect(page.locator(".log-meta output")).toHaveText(/已載入/);
  await expect(bar(page)).toContainText("已選 2 筆");
  const reads = calls;
  await visit(page, "/dashboard");
  await expect(page.locator("[data-pond-code]").first()).toBeVisible();
  await visit(page, "/records");
  await expect(bar(page)).toContainText("已選 2 筆");
  const pending = page.waitForEvent("download");
  await button(bar(page), "匯出所選").click();
  const file = await pending;
  expect(file.suggestedFilename()).toMatch(/所選_.*\.csv$/);
  const text = await readFile(await file.path(), "utf8");
  expect(text).toContain(first);
  expect(text).toContain(second);
  expect(text).not.toContain(excluded);
  expect(calls).toBe(reads);
  await button(bar(page), "清除選取").click();
  await expect(bar(page)).toHaveCount(0);
  await expect(checkboxes(page).first()).not.toBeChecked();
  await expect(button(page, "匯出篩選結果")).toBeEnabled();
});

test.describe("單手巡查", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("搜尋標示池號，切換篩選清掉前次所選，行動版保留原單", async ({ page }) => {
    await page.goto("/records");
    const search = page.getByPlaceholder("池號、家系、批次或內容");
    await search.fill("nr2-3");
    await expect(rows(page).first().locator("strong mark")).toHaveText("NR2-3");
    await expect(page.getByRole("complementary", { name: "作業預覽" })).not.toBeVisible();
    await expect(checkboxes(page).first()).toBeHidden();
    await button(page, "選取").tap();
    await checkboxes(page).first().check();
    await rows(page).nth(1).tap();
    await expect(checkboxes(page).nth(1)).toBeChecked();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(bar(page)).toContainText("已選 2 筆");
    await expect(button(bar(page), "匯出所選")).toBeInViewport({ ratio: 0.95 });
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390);
    await search.fill("12E-1");
    await expect(rows(page)).toHaveCount(0);
    await switchEast(page);
    await expect(search).toHaveValue("");
    await search.fill("12E-1");
    await expect(rows(page).first().locator("strong mark")).toHaveText("12E-1");
    await expect(bar(page)).toHaveCount(0);
    await expect(checkboxes(page).first()).not.toBeChecked();
    await expect(checkboxes(page).first()).toBeHidden();
    await button(page, "選取").tap();
    await rows(page).first().tap();
    await button(page, "取消").tap();
    await expect(bar(page)).toHaveCount(0);
    await rows(page).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });
});

test("作業紀錄只在還能捲動的一側淡出，預覽跟著可讀的列", async ({ page }) => {
  await page.route("**/api/v1/events?*", async (route) => {
    const data: EventPage = await (await route.fetch()).json();
    await route.fulfill({ json: { items: data.items.slice(0, 28) } });
  });
  await page.goto("/records");
  const list = page.locator(".log-window");
  const top = list.locator(".scroll-edge[data-start]");
  const bottom = list.locator(".scroll-edge:not([data-start])");
  await expect(rows(page).first()).toBeVisible();
  await expect(top).toHaveCSS("opacity", "0");
  await expect(bottom).toHaveCSS("opacity", "1");
  const second = page.locator(".log-item").nth(1);
  await list.evaluate((el) => (el.scrollTop = el.querySelector(".log-item")!.clientHeight - 14));
  await expect(top).toHaveCSS("opacity", "1");
  await expect(second).toHaveAttribute("data-active", "true");
  await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(bottom).toHaveCSS("opacity", "0");
  await expect(rows(page).last()).toBeInViewport({ ratio: 0.99 });
  await list.evaluate((el) => (el.scrollTop = 0));
  await expect(top).toHaveCSS("opacity", "0");
});
