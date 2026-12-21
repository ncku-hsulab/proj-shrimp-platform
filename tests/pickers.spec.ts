import { expect, test, type Locator, type Page } from "@playwright/test";

const popup = (page: Page) => page.locator(".picker-surface");
const nativePickers =
  "select, datalist, input:is([type=date], [type=month], [type=time], [type=datetime-local]), input[list]";

async function verifyPosition(page: Page) {
  const trigger = page.locator('.choice-trigger[aria-expanded="true"]');
  const selected = popup(page).locator('[role=option][aria-selected="true"]');
  await expect(selected).toBeInViewport({ ratio: 0.99 });
  await expect
    .poll(async () => {
      const a = await trigger.boundingBox();
      const b = await selected.boundingBox();
      return !a || !b ? Infinity : Math.abs(a.y + a.height / 2 - b.y - b.height / 2);
    })
    .toBeLessThan(2);
}

test("桌面鍵盤可篩池、翻月、輸入閏日與清空，不啟動瀏覽器選單", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-19T08:20:10+08:00"));
  await page.goto("/records");
  await page.locator(".log-panel .filter-toggle").click();
  const pond = page.getByRole("combobox", { name: "池缸", exact: true });
  await expect(pond).toBeVisible();
  await expect(page.locator(nativePickers)).toHaveCount(0);
  await pond.press("ArrowDown");
  const surface = popup(page);
  await verifyPosition(page);
  await page.keyboard.type("NR2-3");
  await expect(surface.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(pond).toHaveText("NR2-3");
  await expect(pond).toBeFocused();
  await pond.press("Enter");
  await verifyPosition(page);
  await page.keyboard.press("End");
  await page.keyboard.press("Escape");
  await expect(pond).toBeFocused();
  await expect(pond).toHaveText("NR2-3");
  const date = page.locator(".date-trigger:visible").first();
  await date.focus();
  await page.keyboard.type("20230229");
  const edit = surface.getByRole("textbox");
  await expect(edit).toHaveValue("20230229");
  await expect(surface.getByRole("button", { name: "套用" })).toBeDisabled();
  await edit.fill("20261220");
  await expect(surface.locator(".date-preview")).toContainText("最晚可選");
  await edit.fill("20240229");
  await expect(surface.locator('[data-date="2024-02-29"]')).toHaveAttribute("aria-pressed", "true");
  await edit.press("Enter");
  await expect(surface).toHaveCount(0);
  await expect(date).toHaveAttribute("data-value", "2024-02-29");
  await date.press("ArrowDown");
  await expect(page.locator('[data-date="2024-02-29"]')).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator('[data-date="2024-03-01"]')).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(surface).toHaveCount(0);
  await expect(date).toHaveAttribute("data-value", "2024-03-01");
  await date.click();
  await surface.getByRole("button", { name: "清除" }).click();
  await expect(date).toHaveAttribute("data-value", "");
});

test.describe("觸控選擇器", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("選單重疊原選項，嵌套的年月日切換不推動篩選頁", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-19T08:20:10+08:00"));
    await page.goto("/records");
    await page.locator(".log-panel .filter-toggle").tap();
    const filters = page.getByRole("dialog", { name: "篩選作業紀錄" });
    await expect(filters).toHaveCSS("transform", "none");
    const pond = filters.getByRole("combobox", { name: "池缸", exact: true });
    await pond.tap();
    await verifyPosition(page);
    await expect(popup(page)).toHaveCSS("animation-name", "picker-unfold");
    await popup(page).getByRole("searchbox").fill("nr2-3");
    await popup(page).getByRole("option").tap();
    await expect(popup(page)).toHaveCount(0);
    await pond.tap();
    await verifyPosition(page);
    await page.touchscreen.tap(292, 350);
    await expect(popup(page)).toHaveCount(0);
    await expect(pond).toHaveText("NR2-3");
    await expect(page.locator(nativePickers)).toHaveCount(0);
    const date = filters.locator(".date-trigger").first();
    await date.tap();
    const zoom = popup(page).locator(".calendar-zoom");
    await expect(popup(page)).toHaveCSS("transform", "none");
    const box = await zoom.boundingBox();
    expect(box).toBeTruthy();
    for (const view of ["month", "year"]) {
      await zoom.tap();
      await expect(popup(page).locator(".field-calendar")).toHaveAttribute("data-view", view);
      expect(Math.abs((await zoom.boundingBox())!.y - box!.y)).toBeLessThan(1);
    }
    for (const d of ["2024", "2024-02", "2024-02-29"]) {
      await popup(page)
        .locator('[data-date="' + d + '"]')
        .tap();
    }
    await expect(date).toHaveAttribute("data-value", "2024-02-29");
    await expect(filters).toBeVisible();
    await expect(page.locator(nativePickers)).toHaveCount(0);
  });
});

// Simulate a phone keyboard panning and shrinking the visible region while
// the CSS layout viewport stays put.
async function keyboardViewport(page: Page, height: number, offsetTop: number) {
  await page.evaluate(
    ({ height, offsetTop }) => {
      const viewport = window.visualViewport!;
      Object.defineProperties(viewport, {
        height: { configurable: true, value: height },
        offsetTop: { configurable: true, value: offsetTop },
      });
      viewport.dispatchEvent(new Event("resize"));
      viewport.dispatchEvent(new Event("scroll"));
    },
    { height, offsetTop },
  );
}
async function inView(target: Locator) {
  await expect(target).toBeVisible();
  await expect
    .poll(() =>
      target.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const clip = el.parentElement
          ?.closest(".field-calendar,.picker-options,.picker-surface")
          ?.getBoundingClientRect();
        const view = window.visualViewport!;
        return Math.max(
          Math.max(view.offsetTop, clip?.top ?? 0) - box.top,
          box.bottom - Math.min(view.offsetTop + view.height, clip?.bottom ?? Infinity),
        );
      }),
    )
    .toBeLessThan(1);
}

test.describe("鍵盤與小視窗", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("直接打字找不到池號，清空後選項仍可見", async ({ page }) => {
    await page.goto("/records");
    await page.locator(".log-panel .filter-toggle").tap();
    const filters = page.locator(".dialog");
    await expect(filters).toHaveCSS("transform", "none");
    const pond = filters.getByRole("combobox", { name: "池缸", exact: true });
    // Escape as soon as virtual focus moves. Never dismiss the filter
    // beneath a just-mounted menu, even during its entrance animation.
    await pond.press("ArrowDown");
    await expect(popup(page).getByRole("listbox")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(popup(page)).toHaveCount(0);
    await expect(pond).toBeFocused();
    await pond.press("x");
    const panel = popup(page);
    await expect(panel).toHaveCSS("transform", "none");
    const search = panel.getByRole("searchbox");
    await expect(search).toBeFocused();
    await expect(panel.getByRole("option")).toHaveCount(0);
    await search.press("Backspace");
    await inView(panel);
    await search.press("Tab");
    await page.keyboard.press("End");
    const current = panel.locator("[role=option][data-current]");
    await inView(current);
    await search.fill("xx");
    await keyboardViewport(page, 368, 85);
    await search.fill("");
    await search.press("PageDown");
    await inView(panel);
    await inView(current);
    await page.keyboard.press("Escape");
    await expect(pond).toBeFocused();
  });
  test("六週日曆在橫向短螢幕保留焦點，鍵盤上方顯示錯誤原因", async ({ page }) => {
    await page.setViewportSize({ width: 680, height: 320 });
    await page.clock.setFixedTime(new Date("2026-05-31T10:10:10+08:00"));
    await page.goto("/records");
    await page.locator(".log-panel .filter-toggle").tap();
    const filters = page.locator(".dialog");
    await expect(filters).toHaveCSS("transform", "none");
    const date = filters.locator(".date-trigger").first();
    await date.press("ArrowDown");
    const layer = popup(page);
    await expect(layer).toHaveCSS("transform", "none");
    const end = layer.locator('[data-date="2026-05-31"]');
    await expect(end).toBeFocused();
    await inView(end);
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowDown");
    await inView(end);
    await layer.getByRole("button", { name: "鍵盤輸入" }).tap();
    const edit = layer.getByRole("textbox");
    await expect(edit).toBeFocused();
    await keyboardViewport(page, 163, 19);
    await inView(layer);
    await inView(edit);
    await edit.fill("20230229");
    const preview = layer.locator(".date-preview");
    await expect(preview).toContainText("日期不存在");
    await inView(preview);
    await expect(layer.getByRole("button", { name: "套用" })).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(date).toBeFocused();
  });
});

test("選單列高與字級跟隨觸發按鈕，懸浮與已選不共用底色", async ({ page }) => {
  await page.goto("/analysis");
  const open = async (name: RegExp) => {
    const trigger = page.getByRole("combobox", { name }).first();
    const height = (await trigger.boundingBox())?.height ?? 0;
    const size = await trigger
      .locator("span:not(.sr-only)")
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    await trigger.click();
    const row = popup(page).getByRole("option").first();
    await expect(popup(page)).toHaveAttribute("data-placed", "");
    const box = await row.boundingBox();
    expect(Math.abs((box?.height ?? 0) - Math.min(44, Math.max(32, height)))).toBeLessThan(2);
    const text = await row.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(Math.abs(text - Math.max(13, size))).toBeLessThan(0.6);
    return row;
  };
  await open(/快捷區間/);
  await page.keyboard.press("Escape");
  await expect(popup(page)).toHaveCount(0);
  await open(/家系/);
  const selected = popup(page).locator('[role=option][aria-selected="true"]');
  await popup(page).getByRole("option").nth(3).hover();
  await expect(selected).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(selected.locator("svg")).toBeVisible();
  const target = await popup(page).getByRole("option").nth(3).boundingBox();
  await expect
    .poll(async () => (await popup(page).locator(".picker-glide").boundingBox())?.y)
    .toBeCloseTo(target?.y ?? 0, 0);
});
