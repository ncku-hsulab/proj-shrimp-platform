import { expect, test, type Page } from "@playwright/test";
import { visit } from "./location";

// Keep tests that exercise a real GPU context separate from the SVG-only
// motion cases. Embedded browsers without WebGL run fallback.spec.ts.
async function openModel(page: Page) {
  await page.goto("/dashboard");
  const webgl = await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
  test.skip(!webgl, "沒有 WebGL2");
  const canvas = page.locator(".site-figure[data-rendered] canvas.site-model");
  await expect(canvas).toHaveCount(1, { timeout: 12000 });
  return canvas;
}

test("立體圖切頁後沿用原場景，平面與立體共用池位", async ({ page }) => {
  const canvas = await openModel(page);
  const initial = await canvas.elementHandle();
  if (!initial) throw new Error("找不到場圖");
  await visit(page, "/records");
  await expect(page.locator(".log-row").first()).toBeVisible();
  expect(await initial.evaluate((el) => el.isConnected)).toBe(false);
  await visit(page, "/dashboard");
  await expect(canvas).toHaveCount(1);
  expect(await initial.evaluate((el) => el.isConnected)).toBe(true);
  // A cached 3D view must not flash the vector preview over the canvas.
  for (const selector of [".site-model", ".plan-structure", ".plan-tank"]) {
    await expect(page.locator(selector).first()).toHaveCSS("transition-duration", "0s");
  }
  await page.getByRole("button", { name: "平面", exact: true }).click();
  await page.locator('[data-pond-code="NR1-3"]').click();
  await page.getByRole("button", { name: "立體", exact: true }).click();
  await expect(canvas).toHaveCount(1);
  await expect(page.locator('[data-pond-code="NR1-3"]')).toHaveAttribute("aria-pressed", "true");
  expect(await initial.evaluate((el) => el.isConnected)).toBe(true);
  await initial.dispose();
});

test("繪圖暫停仍可選池，切換檢視後恢復同一張畫布與池況", async ({ page }) => {
  const canvas = await openModel(page);
  const extension = await canvas.evaluateHandle((node) =>
    (node as HTMLCanvasElement).getContext("webgl2")?.getExtension("WEBGL_lose_context"),
  );
  test.skip(!(await extension.evaluate((ext) => !!ext)), "無法模擬 WebGL 中斷");
  const model = await canvas.elementHandle();
  if (!model) throw new Error("找不到場圖");
  await extension.evaluate((ext) => ext!.loseContext());
  await expect(canvas).toHaveCount(0);
  await page.locator('[data-pond-code="M3"]').click();
  const selected = page.getByRole("heading", { name: "M3", exact: true });
  await expect(selected).toBeVisible();
  await page.getByRole("button", { name: "平面", exact: true }).click();
  await expect(page.locator(".site-model")).toHaveCount(0);
  await page.getByRole("button", { name: "立體", exact: true }).click();
  await expect(page.locator(".site-model")).toHaveCount(1);
  await extension.evaluate((ext) => ext!.restoreContext());
  await expect(canvas).toHaveCount(1);
  expect(await model.evaluate((el) => el === document.querySelector(".site-model"))).toBe(true);
  await expect(selected).toBeVisible();
  await extension.dispose();
  await model.dispose();
});
