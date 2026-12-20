import { expect, test } from "@playwright/test";

test("匯出維持按鈕尺寸，收到失敗回應保留可關閉的錯誤訊息", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/records");
  const action = page.getByTitle("匯出篩選結果");
  await expect(action).toBeEnabled();
  await page.evaluate(() => document.fonts.ready);
  const size = () => action.evaluate((el) => [el.clientWidth, el.clientHeight]);
  const before = await size();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/events?**", async (route) => {
    if (new URL(route.request().url()).searchParams.get("limit") !== "300") return route.continue();
    await gate;
    await route.fulfill({ status: 422, json: { detail: "無法完成這次匯出" } });
  });
  const toast = page.locator(".toast");
  try {
    await action.click();
    await expect(action).toBeDisabled();
    await expect(action.locator('[data-status="running"]')).toBeVisible();
    expect(await size()).toEqual(before);
    await expect(toast).toHaveCount(0);
  } finally {
    release();
  }
  await expect(toast.getByRole("alert")).toHaveText("無法完成這次匯出");
  await expect(toast.locator('[data-status="error"]')).toBeVisible();
  await expect(toast.locator(".toast-track")).toHaveCount(0);
  await expect(action).toBeEnabled();
  await toast.getByRole("button", { name: "關閉通知" }).press("Escape");
  await expect(toast).toHaveCount(0);
});

test.describe("觸控回饋", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("匯出通知避開工具列，下滑收起通知仍保留已選作業", async ({ page }) => {
    await page.goto("/records");
    await page.getByRole("button", { name: "選取", exact: true }).tap();
    await page.locator(".log-row").first().tap();
    const bar = page.getByRole("group", { name: "所選作業" });
    const pending = page.waitForEvent("download");
    await bar.getByRole("button", { name: "匯出所選" }).tap();
    await (await pending).delete();
    const toast = page.locator(".toast");
    await expect(toast.getByRole("status")).toContainText("已匯出 1 筆作業");
    await expect(toast).toHaveCSS("transform", "none");
    const panel = (await toast.boundingBox())!;
    expect(panel.y + panel.height).toBeLessThan((await bar.boundingBox())!.y);
    const screen = await page.context().newCDPSession(page);
    const x = panel.x + panel.width / 2,
      y = panel.y + panel.height / 2;
    try {
      await screen.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      for (const dy of [8, 20, 32, 50]) {
        await screen.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x, y: y + dy }],
        });
      }
      await screen.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } finally {
      await screen.detach();
    }
    await expect(toast).toHaveCount(0, { timeout: 2500 });
    await expect(bar).toContainText("已選 1 筆");
  });
});
