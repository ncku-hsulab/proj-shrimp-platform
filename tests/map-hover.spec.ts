import { expect, test, type Page } from "@playwright/test";

const pond = (page: Page, code: string) => page.locator('[data-pond-code="' + code + '"]');

async function selected(page: Page, code: string) {
  await expect(page.locator(".plan-pond[aria-pressed=true]")).toHaveAttribute(
    "data-pond-code",
    code,
  );
  await expect(page.locator(".inspector-id h2")).toHaveText(code);
}

for (const mode of ["立體", "平面"]) {
  test(mode + "只標示滑過的池，點選或按鍵確認才換池", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: mode, exact: true }).click();
    const first = pond(page, "M1");
    const second = pond(page, "M2");
    await first.click();
    const check = async (code: string) => {
      await selected(page, code);
      if (mode === "立體") await expect(page.locator(".map-beacon b")).toHaveText(code);
    };
    await check("M1");
    await second.hover();
    await expect(second.locator(".plan-hit")).not.toHaveCSS("stroke", "none");
    await expect(second.locator("title")).toHaveCount(0);
    await check("M1");
    await page.mouse.move(0, 0);
    await expect(second.locator(".plan-hit")).toHaveCSS("stroke", "none");
    await check("M1");

    await second.hover();
    await page.mouse.down();
    await check("M1");
    await page.mouse.up();
    await first.hover();
    await check("M2");
    await page.mouse.move(0, 0);
    await check("M2");

    await second.press("ArrowDown");
    await expect(first).toBeFocused();
    await check("M2");
    await first.press("Enter");
    await check("M1");
    await first.press("ArrowUp");
    await expect(second).toBeFocused();
    await check("M1");
    await second.press("Space");
    await check("M2");
  });
}

test("原倍率及放大後拖曳都不誤選，下次點選仍有效", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dashboard");
  await pond(page, "M1").click();
  const target = pond(page, "M3");
  const frame = page.locator(".plan-scroll");
  for (const zoomed of [false, true]) {
    if (zoomed) {
      await page.getByRole("button", { name: "放大", exact: true }).click();
      await expect(pond(page, "M1")).toBeInViewport({ ratio: 0.95 });
    }
    await target.hover();
    const box = await target.boundingBox();
    if (!box) throw new Error("找不到池位");
    const before = await frame.evaluate((el) => el.scrollLeft);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 12, box.y + box.height / 2, { steps: 3 });
    await page.mouse.up();
    await selected(page, "M1");
    if (zoomed) await expect.poll(() => frame.evaluate((el) => el.scrollLeft)).toBeLessThan(before);
  }
  await target.click();
  await selected(page, "M3");
});

test("滑鼠移到新位置後才收到的捲動通知不清掉懸停，繼續捲動才清除", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "放大", exact: true }).click();
  const frame = page.locator(".plan-scroll");
  const result = await frame.evaluate((el) => {
    // Browsers can deliver the scroll notification after pointermove even
    // though hit testing already used the new scroll offset.
    el.scrollTo({ left: 80, behavior: "instant" });
    el.dispatchEvent(new PointerEvent("pointermove", { pointerType: "mouse" }));
    el.dispatchEvent(new Event("scroll"));
    const kept = el.hasAttribute("data-mouse");
    el.scrollTo({ left: 100, behavior: "instant" });
    el.dispatchEvent(new Event("scroll"));
    return { left: el.scrollLeft, kept, cleared: !el.hasAttribute("data-mouse") };
  });
  expect(result).toEqual({ left: 100, kept: true, cleared: true });
});

test.describe("觸控螢幕", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test("點池清掉滑鼠提示，池況跟著點選而非滑過", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "平面", exact: true }).tap();
    const first = pond(page, "M1");
    const second = pond(page, "M2");
    await first.tap();
    const summary = page.locator(".peek-expand b");
    await expect(summary).toHaveText("M1");
    await second.hover();
    await expect(second.locator(".plan-hit")).not.toHaveCSS("stroke", "none");
    await expect(summary).toHaveText("M1");
    await pond(page, "M3").tap();
    await expect(second.locator(".plan-hit")).toHaveCSS("stroke", "none");
    await expect(summary).toHaveText("M3");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});
