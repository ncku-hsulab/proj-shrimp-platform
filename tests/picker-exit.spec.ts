import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("快速重開選單捨棄查詢，選取後 Tab 前進，長按 Escape 不關閉外層", async ({ page }) => {
  await page.goto("/records");
  await page.locator(".log-panel .filter-toggle").tap();
  const filters = page.locator(".dialog");
  await expect(filters).toHaveCSS("transform", "none");
  const pond = filters.getByRole("combobox", { name: "池缸", exact: true });
  const category = filters.getByRole("combobox", { name: "類別", exact: true });
  const picker = page.locator(".picker-surface");
  const list = picker.getByRole("listbox");
  await pond.press("ArrowDown");
  await expect(list).toBeFocused();
  await page.keyboard.type("nr1-5");
  await expect(picker.getByRole("option")).toHaveCount(1);
  // Do not wait for the closing animation between these keystrokes.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Enter");
  await expect(list).toBeFocused();
  await expect(picker.getByRole("searchbox")).toHaveValue("");
  await expect(picker.locator("[data-current]")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(category).toBeFocused();
  await expect(pond).toHaveText("NR1-1");
  await pond.press("ArrowDown");
  await expect(list).toBeFocused();
  await page.keyboard.down("Escape");
  await expect(picker).toHaveCount(0);
  await page.keyboard.down("Escape");
  await page.keyboard.up("Escape");
  await expect(filters).toHaveAttribute("data-state", "open");
  await expect(pond).toBeFocused();
});

test("日曆重開保留已選日期，時間面板取消後按 Enter 不會套用草稿", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-10-08T18:21:14+08:00"));
  await page.goto("/history");
  const opener = page.locator(".moment-button");
  const dialog = page.locator(".dialog");
  await opener.press("Enter");
  await expect(dialog).toHaveCSS("transform", "none");
  const date = dialog.locator(".date-trigger");
  const hour = dialog.getByRole("spinbutton", { name: "小時" });
  await date.press("ArrowDown");
  await expect(page.locator('[data-date="2026-10-01"]')).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-date="2026-09-30"]')).toBeFocused();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  await expect(hour).toBeFocused();
  await expect(date).toHaveAttribute("data-value", "2026-09-30");
  await hour.press("Home");
  await dialog.getByRole("button", { name: "前往" }).focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(opener).toHaveText(/2026-10-01.*18:21:14/);
});
