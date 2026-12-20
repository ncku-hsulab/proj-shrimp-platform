import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const focus = (page: Page) => page.locator('.flow-node[aria-pressed="true"]');

// Other scenarios may create newer batches or finish pending handoffs.
const choosePrimary = (page: Page) =>
  page.locator(".batch-menu button").filter({ hasText: "A017_示範01" }).click();
test("分養流向從原單核對分池、差額與實收，切回批次重用查詢", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.pathname === "/api/v1/events" || url.pathname.startsWith("/api/v1/batches/"))
      requests.push(req.url());
  });
  await page.goto("/batches");
  await choosePrimary(page);
  const flow = page.locator(".flow-view");
  await expect(flow.locator(".flow-node")).toHaveCount(6);
  await expect(flow.locator(".flow-wire")).toHaveCount(5);
  await expect(focus(page)).toHaveText(/差額 -100 尾/);
  const detail = flow.locator(".flow-detail");
  await expect(detail).toContainText("送出 38,600 尾");
  await expect(detail).toContainText("實收 38,500 尾");
  await expect(detail).toContainText("12E-1 19,000 尾");
  await expect(detail).toContainText("12C-1 19,500 尾");
  for (const [name, title] of [
    ["移出原單", "移出紀錄"],
    ["簽收原單", "簽收紀錄"],
  ]) {
    await button(page, name).click();
    await expect(page.getByRole("dialog")).toContainText(title);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await button(page, "跨場移交").click();
  const roster = page.locator(".batch-menu button");
  await roster.filter({ hasText: "T043_示範03" }).click();
  await expect(detail).toContainText("22,800");
  const previous = requests.slice();
  await choosePrimary(page);
  await expect(focus(page)).toContainText("差額 -100 尾");
  await button(page, "移出原單").click();
  await expect(page.getByRole("dialog")).toContainText("移出紀錄");
  expect(requests).toEqual(previous);
  expect(await page.pageErrors()).toEqual([]);
});

test("手機單手切換節點，可回起點、按鍵前進或暫停動點", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/batches");
  await choosePrimary(page);
  const scroll = page.locator(".flow-scroll");
  await expect(focus(page)).toContainText("安南 → 花蓮");
  await expect.poll(() => scroll.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await button(page, "暫停流動").click();
  await expect(page.locator(".flow-dot").first()).toHaveCSS("animation-play-state", "paused");
  await button(page, "回到起點").click();
  await expect(focus(page)).toContainText("放養");
  await expect.poll(() => scroll.evaluate((el) => el.scrollLeft)).toBe(0);
  await button(page, "下一個節點").click();
  await expect(focus(page)).toContainText("LR3");
  await focus(page).press("End");
  await expect(focus(page)).toContainText("12C-1");
  await expect
    .poll(() =>
      focus(page).evaluate((el) => {
        const r = el.getBoundingClientRect(),
          box = el.closest(".flow-scroll")!.getBoundingClientRect();
        return r.left >= box.left && r.right <= box.right;
      }),
    )
    .toBe(true);
  await expect(page.locator(".flow-detail")).toContainText("池期報表");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(await page.pageErrors()).toEqual([]);
});

test("簽收原單缺失時分開列示，亮色及減少動態模式仍可辨識", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("field.appearance", "light"));
  await page.route("**/api/v1/events?*", async (route) => {
    if (new URL(route.request().url()).searchParams.get("kind") === "receive") {
      await route.fulfill({ json: { items: [] } });
    } else await route.continue();
  });
  await page.goto("/batches");
  await choosePrimary(page);
  await expect(page.locator('.flow-node[data-kind="unlinked"]')).toContainText("來源待核");
  await expect(page.locator(".flow-detail")).toContainText("未連接收方池期");
  await expect(page.locator('.flow-wires [data-uncertain="true"]')).toHaveCount(2);
  await expect(page.locator(".flow-dot").first()).toBeHidden();
  await expect(button(page, "簽收原單")).toHaveCount(0);
  const result = await new AxeBuilder({ page })
    .include(".trace-grid")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  expect(await page.pageErrors()).toEqual([]);
});

test("依在池池號查批次，按移交差額核對原單，切換異動及成長仍保留選取", async ({ page }) => {
  await page.goto("/batches");
  const search = page.getByRole("searchbox", { name: "批次、家系、眼標或池號" });
  await search.fill("nr2-3");
  await choosePrimary(page);
  await expect(page.locator(".trace-tally")).toContainText("49,900");
  await expect(page.locator(".trace-places")).toContainText("花蓮 · 12E-1");
  await button(page, "回到起點").click();
  await page.locator(".trace-transfer").first().click();
  await expect(focus(page)).toContainText("差額 -100");
  await button(page, "異動").click();
  await button(page, "查原單").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await button(page, "成長").click();
  await button(page, "整池參考").click();
  await expect(page.locator(".trace-heading h2")).toHaveText("A017_示範01");
  await button(page, "流向").click();
  await expect(focus(page)).toContainText("差額 -100");
  await search.fill("12E-1");
  await expect(page.locator(".batch-menu strong").filter({ hasText: "A017_示範01" })).toHaveCount(
    0,
  );
});
