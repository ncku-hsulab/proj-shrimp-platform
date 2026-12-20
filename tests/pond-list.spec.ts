import { expect, test, type Page } from "@playwright/test";
import { choose } from "./controls";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const rows = (page: Page) => page.getByRole("list", { name: "池位" }).getByRole("button");
const selected = (page: Page) => page.locator('.stream-pond[aria-current="true"]');
const order = (page: Page) => page.getByRole("combobox", { name: "清單排序" });

async function open(page: Page) {
  await page.goto("/dashboard");
  await button(page, "清單").click();
  await expect(selected(page)).toBeInViewport({ ratio: 0.99 });
}

async function fits(page: Page) {
  await expect
    .poll(() =>
      page.locator(".atlas-list").evaluate((list) => {
        const body = list.querySelector(".pond-stream")!;
        const row = list.querySelector(".stream-pond")!;
        const overflow = [
          list,
          body,
          row,
          list.querySelector(".stream-head")!,
          list.querySelector(".stream-order [role=combobox] > span")!,
          document.documentElement,
        ].filter((el) => el.scrollWidth > el.clientWidth + 1);
        return {
          overflow: overflow.map((el) => el.className),
          multipleRows: body.clientHeight >= 2 * row.clientHeight,
          clipped: body.getBoundingClientRect().bottom > innerHeight + 1,
        };
      }),
    )
    .toEqual({ overflow: [], multipleRows: true, clipped: false });
}

test("池位目錄用整列選池，鍵盤瀏覽不改選，切回清單保留閱讀位置", async ({ page }) => {
  await page.setViewportSize({ width: 1352, height: 657 });
  await open(page);
  await fits(page);
  const current = selected(page);
  const code = await current.locator("strong").innerText();
  await expect(page.locator(".inspector-id")).toContainText(code);
  const search = page.getByRole("searchbox");
  const top = await search.evaluate((el) => el.getBoundingClientRect().top);
  await current.press("ArrowDown");
  await expect(current.locator("strong")).toHaveText(code);
  const first = rows(page).first(),
    last = rows(page).last();
  await page.keyboard.press("End");
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 0.99 });
  expect(await search.evaluate((el) => el.getBoundingClientRect().top)).toBeCloseTo(top, 0);
  await page.keyboard.press("Home");
  await expect(first).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("aria-current", "true");
  const next = rows(page).nth(1);
  await next.locator(".stream-count").click();
  await expect(next).toHaveAttribute("aria-current", "true");
  await expect(page.locator(".inspector-id")).toContainText(
    await next.locator("strong").innerText(),
  );
  const list = page.locator(".pond-stream");
  const saved = await list.evaluate((el) => (el.scrollTop = 736));
  await button(page, "平面").click();
  await expect(list).toHaveCount(0);
  await button(page, "清單").click();
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeCloseTo(saved, 0);
  await button(page, "依水溫排序").click();
  await expect(order(page)).toHaveAttribute("data-value", "temp");
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBe(0);
});

test("排序、全場快篩與原頁切場不混用池位", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1352, height: 657 });
  await open(page);
  const attention = page.locator(".atlas-list .legend").getByRole("button", { name: /待追蹤/ });
  await attention.click();
  await expect(attention).toHaveAttribute("aria-pressed", "true");
  await expect(rows(page).first()).toContainText("待追蹤");
  await expect(rows(page).filter({ hasNotText: "待追蹤" })).toHaveCount(0);
  await button(page, "清除篩選").click();
  await choose(order(page), "count");
  await button(page, "改為遞減").click();
  const search = page.getByRole("searchbox");
  await search.fill("NR");
  await expect(rows(page).first()).toContainText("NR");
  const firstCode = await rows(page).first().locator("strong").innerText();
  await search.press("Enter");
  await expect(page.locator(".inspector-id")).toContainText(firstCode);
  const site = page.getByRole("combobox", { name: "切換場域" });
  await choose(site, "hualien");
  await expect(search).toHaveValue("");
  await expect(rows(page).first()).not.toContainText("NR");
  await expect(order(page)).toHaveAttribute("data-value", "count");
  await page.setViewportSize({ width: 961, height: 540 });
  await fits(page);
  await button(page, "展開側欄").click();
  await fits(page);
  await choose(site, "annan");
  await expect(search).toHaveValue("NR");
  await expect(selected(page).locator("strong")).toHaveText(firstCode);
});

test.describe("手持裝置池位目錄", () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });
  test("依排序切換量測指標，橫直向都能讀數並點開池況", async ({ page }) => {
    await open(page);
    const count = button(page, "依帳面尾數排序");
    await count.press("Enter");
    await expect(count).toBeFocused();
    await expect(count).toHaveAttribute("aria-pressed", "true");
    await choose(order(page), "oxygen");
    await button(page, "改為遞減").tap();
    await expect(rows(page).first().locator(".stream-oxygen")).toContainText("mg/L");
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [536, 844],
      [568, 320],
      [844, 390],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await fits(page);
      await expect(order(page)).toBeInViewport({ ratio: 1 });
      await expect(rows(page).first().locator(".stream-oxygen")).toBeVisible();
    }
    const first = rows(page).first();
    const code = await first.locator("strong").innerText();
    await first.locator(".stream-oxygen").tap();
    await expect(page.getByRole("dialog", { name: code + " 池況" })).toBeVisible();
  });
});
