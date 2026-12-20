import { expect, test, type Locator, type Page } from "@playwright/test";

async function review(page: Page) {
  await page.goto("/tasks/grow/water");
  await page.getByRole("button", { name: "批次登記" }).click();
  const dialog = page.getByRole("dialog", { name: "批次巡池" });
  const first = dialog.getByLabel("NR2-1 水溫", { exact: true });
  const second = dialog.getByLabel("NR2-2 水溫", { exact: true });
  await first.fill("27.9");
  await second.fill("0");
  const check = dialog.getByRole("button", { name: "核對 2 池" });
  await check.click();
  const edit = (code: string) => dialog.getByRole("button", { name: "修改 " + code });
  const row = dialog
    .getByRole("listitem")
    .filter({ has: page.getByText("NR2-2", { exact: true }) });
  await expect(row).toBeVisible();
  // Raw touch coordinates must be sampled after the sheet settles.
  await dialog.evaluate(async (el) => {
    await Promise.allSettled(el.getAnimations().map((a) => a.finished));
  });
  return { check, edit, first, second, row };
}

test("巡池核對保留原本的鍵盤修改入口", async ({ page }) => {
  const { first, edit } = await review(page);
  await edit("NR2-1").press("Enter");
  await expect(first).toBeFocused();
  await expect(first).toHaveValue("27.9");
});

test.describe("巡池觸控核對", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("右滑修改指定池，回拉、取消和短滑都保留整批草稿", async ({ page }) => {
    const { check, edit, first, second, row } = await review(page);
    const screen = await page.context().newCDPSession(page);
    async function swipe(target: Locator, distances: number[], cancel = false) {
      await target.scrollIntoViewIfNeeded();
      const box = (await target.boundingBox())!;
      const x = box.x + 18;
      const y = box.y + box.height / 2;
      await screen.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      for (const dx of distances) {
        await screen.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x: x + dx, y }],
        });
      }
      if (distances.at(-1)! >= 90) {
        await expect(row.locator(".swipe-row")).toHaveAttribute("data-ready", "true");
        await expect(row.locator(".swipe-action")).toHaveCSS("opacity", "1");
      }
      await screen.send("Input.dispatchTouchEvent", {
        type: cancel ? "touchCancel" : "touchEnd",
        touchPoints: [],
      });
    }
    const content = row.locator(".rounds-review-content");
    const code = row.locator("strong");
    try {
      await swipe(code, [20, 44]);
      await expect(content).toHaveCSS("transform", "none");
      await swipe(code, [20, 90, 22]);
      await expect(content).toHaveCSS("transform", "none");
      await swipe(code, [20, 96], true);
      await expect(content).toHaveCSS("transform", "none");
      await expect(edit("NR2-1")).toBeVisible();
      await swipe(code, [20, 52, 99]);
    } finally {
      await screen.detach();
    }
    await expect(second).toBeFocused();
    await expect(second).toHaveValue("0");
    await second.fill("27.4");
    await check.press("Enter");
    await expect(row).toContainText("27.4");
    await edit("NR2-1").tap();
    await expect(first).toBeFocused();
    await expect(first).toHaveValue("27.9");
    expect(await page.pageErrors()).toEqual([]);
  });
});
