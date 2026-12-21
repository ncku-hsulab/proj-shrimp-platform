import { expect, test } from "@playwright/test";

test("交接明細可分別預覽送方和收方的池位，Esc 先收起定位圖", async ({ page }) => {
  await page.goto("/transfers");
  await page.locator(".exchange-line").filter({ hasText: "LR3" }).click();
  const origin = page.locator('.exchange-comparison [data-pond="LR3"]');
  const destination = page.locator('.exchange-destinations [data-pond="12E-1"]');
  const preview = page.locator(".pond-location");
  await origin.hover();
  await expect(preview).toContainText("安南試驗場 · 預苗區");
  await expect(preview.locator("strong")).toHaveText("LR3");
  await page.getByRole("button", { name: /12E-1/ }).focus();
  await destination.hover();
  await expect(preview).toContainText("花蓮場 · 十二池區");
  await expect(preview.locator("strong")).toHaveText("12E-1");
  await page.keyboard.press("Escape");
  await expect(preview).toHaveCount(0);
  await expect(destination).toBeVisible();
  await destination.click();
  await expect(page.locator('[data-pond-code="12E-1"]')).toHaveAttribute("aria-pressed", "true");
});

test.describe("觸控定位", () => {
  test.use({ viewport: { width: 668, height: 320 }, isMobile: true, hasTouch: true });
  test("長按交接單池號不開關明細，橫向預覽完整，放開後仍可點按", async ({ page }) => {
    await page.goto("/transfers");
    const row = page.locator(".exchange-line").first();
    await expect(row).toHaveAttribute("aria-expanded", "true");
    const code = row.locator(".pond-code");
    await code.scrollIntoViewIfNeeded();
    const box = (await code.boundingBox())!;
    const session = await page.context().newCDPSession(page);
    try {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
      });
      const preview = page.locator(".pond-location");
      await expect(preview).toBeInViewport({ ratio: 1 });
      await expect(preview.locator("strong")).toHaveText(await code.innerText());
      await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect(row).toHaveAttribute("aria-expanded", "true");
      await code.tap();
      await expect(row).toHaveAttribute("aria-expanded", "false");
      await expect(preview).toHaveCount(0);
    } finally {
      await session.detach();
    }
  });
});

test("批次節點以每筆交接的場別定位，停留不切換節點", async ({ page }) => {
  await page.goto("/batches");
  await page.locator(".batch-menu button").filter({ hasText: "A017_示範01" }).click();
  const detail = page.locator(".flow-detail");
  const preview = page.locator(".pond-location");
  await detail.locator('[data-pond="LR3"]').hover();
  await expect(preview).toContainText("安南試驗場");
  await detail.locator('[data-pond="12C-1"]').hover();
  await expect(preview).toContainText("花蓮場");
  await page.keyboard.press("Escape");
  await expect(preview).toHaveCount(0);
  await expect(detail).toContainText("差額 -100 尾");
});

test("家系分析的批次池號可直接預覽，保留原來的比較選擇", async ({ page }) => {
  await page.goto("/analysis");
  const list = page.locator(".lineage-list");
  await list.getByRole("button", { name: "A17 的批次" }).click();
  const selected = list.locator(".batch-stays .batch-stays button").first();
  await selected.click();
  await page.getByRole("button", { name: "池位歷程" }).click();
  const other = page.locator(".growth-tree .pond-code").first();
  const code = await other.innerText();
  await other.hover();
  await expect(page.locator(".pond-location strong")).toHaveText(code);
  await expect(selected).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".growth-tree > button")).toHaveAttribute("aria-pressed", "true");
});
