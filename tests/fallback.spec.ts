import { expect, test } from "@playwright/test";

test.use({ launchOptions: { args: ["--disable-webgl"] } });
test("不支援 WebGL 的內嵌瀏覽器可直接操作向量場圖", async ({ page }) => {
  await page.goto("/dashboard");
  expect(await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))).toBe(
    false,
  );
  await expect(page.locator("[data-pond-code]")).toHaveCount(72);
  await page.locator('[data-pond-code="NR1-3"]').click();
  await expect(page.getByRole("heading", { name: "NR1-3", exact: true })).toBeVisible();
  await expect(page.locator(".site-figure")).not.toHaveAttribute("data-rendered", "true");
  expect(await page.pageErrors()).toEqual([]);
});
