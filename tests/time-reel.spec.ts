import { pickDate } from "./controls";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const wheel = (p: Page, name: string) => p.getByRole("spinbutton", { name, exact: true });
const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
test("回看時間可點、滑、鍵入，完成才更新一次，無效時間不推動滾輪", async ({ page }) => {
  const times: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname.startsWith("/api/v1/history/")) times.push(url.searchParams.get("at")!);
  });
  await page.clock.setFixedTime(new Date("2026-10-08T08:20:10+08:00"));
  await page.goto("/history");
  const at = page.locator(".moment-button");
  await expect(at).toHaveText(/2026-10-01.*08:20:10/);
  await expect.poll(() => times.length).toBe(1);
  await at.tap();
  const minute = wheel(page, "分鐘");
  const hour = wheel(page, "小時");
  await expect(page.locator(".dialog")).toHaveCSS("transform", "none");
  const box = (await minute.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2 + 44);
  await expect(minute).toHaveAttribute("aria-valuenow", "21");
  await pickDate(page.getByLabel("日期（台北）"), "2026-10-08");
  await expect(button(page, "前往")).toBeDisabled();
  await expect(page.getByText("不能晚於現在")).toBeVisible();
  expect(Math.abs((await minute.boundingBox())!.y - box.y)).toBeLessThan(1);
  await hour.press("Home");
  await hour.press("ArrowDown");
  await expect(hour).toHaveAttribute("aria-valuenow", "23");
  await hour.press("0");
  await hour.press("7");
  await expect(hour).toHaveAttribute("aria-valuenow", "7");
  const second = wheel(page, "秒");
  await second.press("End");
  await second.press("ArrowUp");
  await expect(second).toHaveAttribute("aria-valuenow", "0");
  const drag = await page.context().newCDPSession(page);
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await drag.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await drag.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x, y: y - 46 }],
  });
  await page.waitForTimeout(120);
  await drag.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await drag.detach();
  await expect(minute).toHaveAttribute("aria-valuenow", "22");
  expect(times.length).toBe(1);
  const scan = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(scan.violations).toEqual([]);
  await button(page, "前往").tap();
  await expect(at).toContainText("07:22:00");
  expect(times).toHaveLength(2);
  expect(times[1]).toBe("2026-10-08T07:22:00+08:00");
});
test("鍵入時間可省略冒號或使用一位小時，完整時分秒不會跳過分鐘", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-10-08T18:21:14+08:00"));
  await page.goto("/history");
  const at = page.locator(".moment-button");
  const hour = wheel(page, "小時");
  const minute = wheel(page, "分鐘");
  const second = wheel(page, "秒");
  await at.press("Enter");
  await expect(page.locator(".dialog")).toHaveCSS("transform", "none");
  await hour.focus();
  await page.keyboard.type("07:42");
  await expect(minute).toHaveAttribute("aria-valuenow", "42");
  await expect(second).toHaveAttribute("aria-valuenow", "14");
  await hour.focus();
  await page.keyboard.type("094119");
  await expect(minute).toHaveAttribute("aria-valuenow", "41");
  await expect(second).toHaveAttribute("aria-valuenow", "19");
  await hour.focus();
  await page.keyboard.type("1:15:29");
  await expect(hour).toHaveAttribute("aria-valuenow", "1");
  await expect(minute).toHaveAttribute("aria-valuenow", "15");
  await expect(second).toHaveAttribute("aria-valuenow", "29");
  await hour.focus();
  await page.keyboard.type("07");
  await page.keyboard.press("Shift+Semicolon");
  await expect(minute).toBeFocused();
  await page.keyboard.type("42:36");
  await expect(second).toBeFocused();
  await button(page, "前往").tap();
  await expect(at).toContainText("07:42:36");
});
test("巢狀時間面板取消時保留原值，完成不會送出外層表單", async ({ page }) => {
  await page.goto("/ponds");
  await page.locator(".peek-expand").tap();
  await button(page, "測水質").first().tap();
  const open = page.locator(".time-trigger").first();
  await expect(open).toBeVisible();
  const prev = await open.innerText();
  await open.tap();
  await wheel(page, "小時").press("End");
  await page.keyboard.press("Escape");
  await expect(page.locator(".clock-reel")).toHaveCount(0);
  expect(await open.innerText()).toBe(prev);
  await open.tap();
  await pickDate(page.getByLabel("日期（台北）"), "2026-01-01");
  await wheel(page, "小時").press("Home");
  await wheel(page, "分鐘").press("End");
  await button(page, "完成").tap();
  await expect(open).toContainText("00:59");
  await expect(button(page, "儲存紀錄")).toBeVisible();
});
test("補登餐次的時間預設未填，午夜與跨日分開選", async ({ page }) => {
  const now = new Date(Date.now() + 8 * 3600000);
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0))
    .toISOString()
    .slice(0, 10);
  await page.goto("/tasks/grow/feed");
  await button(page, "單池月曆").tap();
  await pickDate(page.getByLabel("作業月份"), day.slice(0, 7));
  await page.locator('[data-day="' + day + '"]').click();
  await button(page, "新增餐次").tap();
  const input = page.locator('input[name="feedTime"]');
  await expect(input).toHaveValue("");
  const open = page.locator(".time-trigger");
  await open.tap();
  await expect(page.getByRole("spinbutton")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(page.locator(".clock-reel")).toHaveCount(0);
  await expect(input).toHaveValue("");
  await open.tap();
  await button(page, "完成").tap();
  await expect(input).toHaveValue("00:00");
  const next = page.getByLabel(/跨夜投餵/);
  await expect(next).not.toBeChecked();
  await next.check();
  await expect(input).toHaveValue("00:00");

  // Radix can focus a newly opened sheet before its document-level Escape
  // handler takes ownership. Exercise that exact boundary on the next open.
  const [cancelled] = await Promise.all([
    page.evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          function cancel(event: FocusEvent) {
            const target = event.target;
            if (
              !(target instanceof HTMLElement) ||
              !target.closest(".dialog")?.querySelector(".clock-reel")
            )
              return;
            document.removeEventListener("focusin", cancel, true);
            const escape = new KeyboardEvent("keydown", {
              key: "Escape",
              code: "Escape",
              bubbles: true,
              cancelable: true,
            });
            resolve(!target.dispatchEvent(escape));
          }
          document.addEventListener("focusin", cancel, true);
        }),
    ),
    open.press("Enter"),
  ]);
  expect(cancelled).toBe(true);
  await expect(page.locator(".clock-reel")).toHaveCount(0);
  await expect(open).toBeFocused();
  await expect(input).toHaveValue("00:00");
  await expect(next).toBeChecked();
});
