import { expect, test } from "@playwright/test";

test("作業照片收合保留待附加的照片與註解，長檔名不擠出手機畫面", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/records");
  await page.locator(".log-row").first().click();
  const toggle = page.getByRole("button", { name: /作業照片/ });
  await toggle.click();
  const bytes = await page.screenshot({ clip: { x: 0, y: 0, width: 30, height: 30 } });
  await page.getByLabel("照片註解").fill("試拍");
  await page
    .locator(".photo-box input[type=file]")
    .setInputFiles({ name: "測試照片".repeat(14) + ".png", mimeType: "image/png", buffer: bytes });
  const picker = page.locator(".photo-picker");
  await toggle.click();
  await expect(picker).toHaveCount(0);
  await toggle.click();
  await expect(picker.locator("img")).toBeVisible();
  await expect(page.getByLabel("照片註解")).toHaveValue("試拍");
  expect(await picker.evaluate((el) => el.getBoundingClientRect().right)).toBeLessThanOrEqual(320);
  await page.getByRole("button", { name: "移除已選照片" }).click();
  await expect(page.getByRole("button", { name: "附加照片" })).toBeDisabled();
});
