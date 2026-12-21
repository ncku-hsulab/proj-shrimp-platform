import { expect, test, type Page } from "@playwright/test";
import { pickDate } from "./controls";

// A six-week month with a gap keeps the scroll and keyboard cases independent
// of the day on which the demo database happens to be seeded.
async function openJournal(page: Page, path: "/journal" | "/notes") {
  const month = "2025-03";
  const days = Array.from({ length: 31 }, (_, i) => ({
    date: month + "-" + String(i + 1).padStart(2, "0"),
    count: i + 1,
  }));
  days.splice(1, 1);
  await page.route("**/api/v1/diary/annan?month=" + month, (route) =>
    route.fulfill({ json: { site: "annan", month, days, notes: [] } }),
  );
  await page.goto(path);
  await pickDate(page.getByLabel("記事月份"), month);
  await expect(page.locator("#journal-2025-03-31")).toBeVisible();
}

async function frame(page: Page) {
  return page.locator(".diary-controls").evaluate((bar) => {
    const main = bar.closest("main")!;
    // Phones keep the title in the top bar, above the filters.
    const title = document.querySelector("h1")!.getBoundingClientRect();
    const bounds = bar.getBoundingClientRect();
    const left = main.getBoundingClientRect().left + parseFloat(getComputedStyle(main).paddingLeft);
    const scrollers = Array.from(main.querySelectorAll("*")).filter(
      (el) =>
        /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1,
    );
    return {
      titleY: title.y,
      left: Math.abs(title.left - left),
      top: Math.abs(bounds.top - parseFloat(getComputedStyle(bar).top)),
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      nested: scrollers.length,
    };
  });
}
async function checkScroll(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await expect
    .poll(() => page.locator("main").evaluate((el) => Math.round(el.getBoundingClientRect().right)))
    .toBe(width);
  await page.evaluate(() => scrollTo(0, 0));
  const before = await frame(page);
  expect(before.left).toBeLessThan(1);
  expect(before.over).toBe(0);
  expect(before.nested).toBe(0);
  await page.evaluate(() => scrollTo(0, 520));
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200);
  const after = await frame(page);
  expect(after.titleY).toBe(before.titleY);
  expect(after.left).toBeLessThan(1);
  expect(after.top).toBeLessThan(1);
  await expect(page.getByRole("heading", { name: "月記", exact: true })).toBeInViewport({
    ratio: 1,
  });
  await expect(page.getByLabel("記事池位")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "整月彙整" })).toBeInViewport({ ratio: 1 });
}

test("瀏覽月記保留標題和條件，月曆能跳過沒有作業的日子並定位時間軸", async ({ page }) => {
  await openJournal(page, "/notes");
  await expect(page.locator(".page-create")).toHaveCount(0);
  const calendar = page.getByRole("navigation", { name: "作業日曆" });
  for (const width of [1352, 961, 1440]) {
    await checkScroll(page, width, 657);
    await expect(calendar).toBeInViewport({ ratio: 1 });
  }
  const first = calendar.locator('[data-date="2025-03-01"]');
  await first.focus();
  await page.keyboard.press("ArrowRight");
  const target = calendar.locator('[data-date="2025-03-03"]');
  await expect(target).toBeFocused();
  await page.keyboard.press("Enter");
  const day = page.locator("#journal-2025-03-03");
  await expect(day).toBeFocused();
  await expect(day).toBeInViewport({ ratio: 1 });
  await expect(target).toHaveAttribute("aria-current", "location");
  await page.getByRole("button", { name: "整月彙整" }).click();
  await expect(page.getByRole("heading", { name: "池月記" })).toBeInViewport();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
});

test.describe("手機月記", () => {
  test.use({
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
    viewport: { width: 390, height: 844 },
  });
  test("月份完整顯示，滑到月底仍能開啟記事和切換彙整", async ({ page }) => {
    await openJournal(page, "/journal");
    const add = page.getByRole("button", { name: "記事", exact: true });
    await expect(page.locator(".diary-calendar")).toBeHidden();
    for (const width of [390, 320]) {
      await checkScroll(page, width, 710);
      await expect(add).toBeInViewport({ ratio: 1 });
      const date = page.locator(".diary-filters .date-trigger > span").first();
      await expect(date).toBeVisible();
      expect(await date.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
    // External keyboards also need a clear path past the floating add button.
    await page.evaluate(() => scrollTo(0, 0));
    await page.locator(".journal-day header button").first().focus();
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      const clear = await page.evaluate(() => {
        const item = document.activeElement!;
        const box = item.getBoundingClientRect();
        return item.contains(
          document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
        );
      });
      expect(clear).toBe(true);
    }
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const last = await page.locator(".journal-day").last().boundingBox();
    expect(last!.y + last!.height).toBeLessThan((await add.boundingBox())!.y);
    await add.tap();
    const sheet = page.getByRole("dialog", { name: "新增記事" });
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await page.getByRole("button", { name: "整月彙整" }).tap();
    await expect(page.getByRole("heading", { name: "池月記" })).toBeInViewport();
    await expect(page.getByLabel("記事月份")).toHaveAttribute("data-value", "2025-03");
  });
});
