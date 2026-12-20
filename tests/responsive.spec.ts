import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const dialog = (page: Page) => page.getByRole("dialog").last();
test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((e) => e.message)).toEqual([]);
});

test("區域放大、切換平面、跨區查找與切頁返回", async ({ page }) => {
  await page.goto("/dashboard");
  const zone = page.getByLabel("定位區域");
  await zone.selectOption({ label: "催熟區" });
  await expect(page.locator('[data-pond-code="M1"]')).toBeInViewport({ ratio: 0.7 });
  await expect(button(page, "縮小")).toBeEnabled();
  await button(page, "平面").click();
  await expect(button(page, "縮小")).toBeDisabled();
  await expect(page.locator("[data-pond-code]")).toHaveCount(72);
  await button(page, "立體").click();
  await expect(zone).toHaveValue("催熟區");
  await page.keyboard.press("/");
  const input = dialog(page).getByRole("searchbox");
  await input.fill("D6");
  await input.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "D6", exact: true })).toBeVisible();
  await expect(page.locator('[data-pond-code="D6"]')).toBeInViewport({ ratio: 0.75 });
  await expect(zone).toHaveValue("");
  await page.getByRole("link", { name: "作業紀錄" }).click();
  await page.getByRole("link", { name: "場域總覽" }).click();
  await expect(page.locator('[data-pond-code="D6"]')).toBeInViewport({ ratio: 0.75 });
  await button(page, "重設比例").click();
  await expect(button(page, "縮小")).toBeDisabled();
});

test.describe("手機工作區", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("掃碼直達、切頁不重開舊視窗、收合篩選保留條件", async ({ page }) => {
    await page.goto("/p/hualien/E1");
    await expect(dialog(page).getByRole("heading", { name: "12E-1 池況" })).toBeVisible();
    await dialog(page).getByRole("button", { name: "池期報表" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(button(page, "下載 CSV")).not.toBeVisible();
    await button(page, "匯出").click();
    await expect(button(page, "下載 CSV")).toBeVisible();
    await page.getByRole("link", { name: "場域總覽" }).click();
    await expect(page.locator(".peek-expand")).toContainText("12E-1");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
    await page.getByRole("link", { name: "作業", exact: true }).click();
    await page.getByRole("link", { name: "作業紀錄" }).click();
    await expect(page.getByRole("combobox", { name: "池缸", exact: true })).toBeHidden();
    await expect(page.locator(".choose-site")).toHaveAccessibleName("花蓮場");
    await button(page, "篩選").click();
    await page.getByRole("combobox", { name: "池缸", exact: true }).selectOption("12E-1");
    await button(page, "套用篩選").click();
    await expect(button(page, "篩選 1")).toBeVisible();
    await expect(page.locator(".filter-selection")).toContainText("花蓮場 · 12E-1");
    await expect(page.locator(".log-row").first()).toContainText("12E-1");
    await page.getByRole("link", { name: "作業", exact: true }).click();
    await page.getByRole("link", { name: "場務交班" }).click();
    await page.getByRole("link", { name: "作業", exact: true }).click();
    await page.getByRole("link", { name: "作業紀錄" }).click();
    await expect(page.locator(".filter-selection")).toContainText("花蓮場 · 12E-1");
    await button(page, "重設").click();
    await expect(button(page, "篩選")).toBeVisible();
  });

  test("亮色及純黑的池圖控制和讀值保持足夠對比", async ({ page }) => {
    await page.goto("/dashboard");
    for (const mode of ["亮色", "純黑"]) {
      await page.locator(".account").click();
      await button(page, mode).click();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.locator(".peek-data")).toHaveCSS("opacity", "1");
      const scan = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
      expect(scan.violations.map((v) => v.nodes.map((n) => [n.target, n.failureSummary]))).toEqual(
        [],
      );
    }
  });

  test("池況可上滑展開、下滑收合", async ({ page }) => {
    await page.goto("/dashboard");
    const client = await page.context().newCDPSession(page);
    async function swipe(selector: string, distance: number) {
      const element = page.locator(selector).last();
      await expect(element).toBeVisible();
      const box = await element.boundingBox();
      if (!box) throw new Error("找不到滑動區域");
      const x = Math.round(box.x + box.width / 2),
        y = Math.round(box.y + box.height / 2);
      await client.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      for (let step = 1; step <= 9; step++) {
        await client.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x, y: y + (step * distance) / 9 }],
        });
        await page.evaluate(
          () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
        );
      }
      await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    await swipe(".peek-expand", -100);
    await expect(dialog(page).getByRole("heading", { name: "NR2-3 池況" })).toBeVisible();
    await page.waitForFunction(() => {
      const dialog = getComputedStyle(document.querySelector(".dialog")!);
      return (
        dialog.opacity === "1" &&
        (dialog.transform === "none" || new DOMMatrixReadOnly(dialog.transform).isIdentity)
      );
    });
    await swipe(".sheet-grip", 165);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator(".peek-expand")).toContainText("NR2-3");
  });
});
