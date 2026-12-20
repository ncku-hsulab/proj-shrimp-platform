import { expect, test, type Page } from "@playwright/test";
import type { BroodView } from "../apps/dashboard/src/api/types";

async function singleScroll(page: Page) {
  expect(
    await page.locator("#content").evaluate((root) => ({
      tooWide: document.documentElement.scrollWidth > innerWidth + 1,
      nested: [...root.querySelectorAll("*")]
        .filter(
          (el) =>
            el.scrollHeight > el.clientHeight + 1 &&
            ["scroll", "auto"].includes(getComputedStyle(el).overflowY),
        )
        .map((el) => el.className),
      clippedTabs: [...root.querySelectorAll(".segments button")]
        .filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.textContent),
    })),
  ).toEqual({ tooWide: false, nested: [], clippedTabs: [] });
}

test("批次翻頁只換名冊，搜尋可直接定位其他頁的批次", async ({ page }) => {
  await page.setViewportSize({ width: 961, height: 680 });
  await page.goto("/batches");
  const pager = page.getByRole("group", { name: "批次分頁" });
  const title = page.locator(".trace-heading h2");
  const selected = await title.innerText();
  await expect(page.locator(".flow-stage")).toBeVisible();
  await singleScroll(page);
  await pager.getByRole("button", { name: "下一頁" }).click();
  await expect(page.locator(".batch-menu [aria-pressed=true]")).toHaveCount(0);
  await expect(title).toHaveText(selected);
  const next = await page.locator(".batch-menu strong").first().innerText();
  await pager.getByRole("button", { name: /回到已選批次/ }).click();
  await expect(page.locator(".batch-menu [aria-pressed=true] strong")).toHaveText(selected);
  const search = page.getByRole("searchbox", { name: "批次、家系、眼標或池號" });
  await search.fill(next);
  await search.press("Enter");
  await expect(title).toHaveText(next);
  await search.clear();
  await expect(page.locator(".batch-menu [aria-pressed=true] strong")).toHaveText(next);
  await singleScroll(page);
});

test("眼標名冊分頁保留鍵盤焦點，翻閱其他頁不會誤換個體", async ({ page }) => {
  await page.route("**/api/v1/brood", async (route) => {
    const data: BroodView = await (await route.fetch()).json();
    data.animals.push(
      ...Array.from({ length: 110 }, (_, i) => ({
        ...data.animals[0],
        id: "roster-" + i,
        tag: "ROW-" + i,
      })),
    );
    await route.fulfill({ json: data });
  });
  await page.setViewportSize({ width: 1100, height: 688 });
  await page.goto("/breeding");
  const pager = page.getByRole("group", { name: "眼標分頁" });
  const title = page.locator(".brood-tag h2");
  const selected = await title.innerText();
  await pager.getByRole("button", { name: "下一頁" }).click();
  await expect(title).toHaveText(selected);
  await expect(page.locator(".brood-list [aria-pressed=true]")).toHaveCount(0);
  await singleScroll(page);
  await page.locator('.brood-list [tabindex="0"]').press("End");
  const active = page.locator(".brood-person[aria-pressed=true]");
  await expect(active).toBeFocused();
  await expect(title).toHaveText("ROW-109");
  await active.press("Home");
  await expect(active).toBeFocused();
  await expect(title).toHaveText(selected);
  await active.press("PageDown");
  await expect(active).toBeFocused();
  await expect(title).not.toHaveText(selected);
  await singleScroll(page);
});

test.describe("窄螢幕名冊", () => {
  test.use({ viewport: { width: 320, height: 680 }, isMobile: true, hasTouch: true });
  test("批次切換、個體資料與家系的膠囊選項完整顯示", async ({ page }) => {
    await page.goto("/batches");
    await expect(page.locator(".flow-stage")).toBeVisible();
    await singleScroll(page);
    const pager = page.getByRole("group", { name: "批次分頁" });
    await pager.getByRole("button", { name: "下一頁" }).tap();
    await singleScroll(page);
    await page.locator(".batch-menu button").first().tap();
    await expect(page.locator(".batch-menu [aria-pressed=true]")).toHaveCount(1);
    await page.goto("/tags");
    await expect(page.getByRole("button", { name: "上眼標" })).toHaveCount(0);
    const title = page.locator(".brood-tag h2");
    const first = await title.innerText();
    await page.getByRole("button", { name: "下一尾" }).tap();
    await expect(title).not.toHaveText(first);
    await page.getByRole("button", { name: "配對與子代" }).tap();
    await singleScroll(page);
    await page.goto("/families");
    await page.getByRole("button", { name: "在池群體", exact: true }).tap();
    await singleScroll(page);
  });
});
