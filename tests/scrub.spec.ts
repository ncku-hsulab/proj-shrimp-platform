import { test, expect, type Locator, type Page } from "@playwright/test";

async function openTask(page: Page, task: "feed" | "sample") {
  await page.goto("/tasks/grow/" + task);
  await page
    .locator(".assignment-list")
    .getByRole("button", { name: /^NR2-3 / })
    .click();
  await expect(page.locator(".dialog")).toHaveCSS("transform", "none");
}

async function center(field: Locator) {
  await field.scrollIntoViewIfNeeded();
  const box = (await field.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test("秤重可拖動、鍵入、分段微調，取消拖動不會關閉編輯頁", async ({ page }) => {
  await openTask(page, "sample");
  const weight = page.locator("input[name=totalWeightG]");
  const count = page.locator("input[name=sampleCount]");
  const mean = page.locator(".sample-mass output strong");
  await weight.fill("63.5");
  await weight.press("Enter");
  await expect(count).toBeFocused();
  await page.keyboard.type("5");
  await expect(mean).toHaveText("12.7");
  const { x, y } = await center(weight);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 25, y, { steps: 5 });
  await expect(weight).toHaveValue("63.9");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(weight).toHaveValue("63.5");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 25, y, { steps: 5 });
  await page.mouse.up();
  await expect(mean).toHaveText("12.78");
  await weight.press("Alt+ArrowUp");
  await expect(weight).toHaveValue("63.91");
  await weight.press("PageDown");
  await expect(weight).toHaveValue("62.91");
  await count.press("Alt+ArrowUp");
  await expect(count).toHaveValue("6");
});

test.describe("單手填寫", () => {
  test.use({ viewport: { width: 390, height: 812 }, hasTouch: true, isMobile: true });
  test("拖曳才調整，直向滑動或中斷都不改寫，輕點仍可精確輸入", async ({ page }) => {
    await openTask(page, "feed");
    const field = page.getByRole("spinbutton", { name: "實投量" });
    await page.locator(".material-key").first().tap();
    await expect(field).toHaveAccessibleDescription(/單位 g/);
    const client = await page.context().newCDPSession(page);
    try {
      async function drag(dx: number, dy: number, cancel = false) {
        const origin = await center(field);
        await client.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [origin],
        });
        for (let i = 1; i <= 4; i++) {
          await client.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x: origin.x + (dx * i) / 4, y: origin.y + (dy * i) / 4 }],
          });
        }
        await client.send("Input.dispatchTouchEvent", {
          type: cancel ? "touchCancel" : "touchEnd",
          touchPoints: [],
        });
      }
      await drag(-40, 0);
      await expect(field).toHaveValue("");
      await drag(41, 0);
      await expect(field).toHaveValue("6");
      await expect(field).not.toBeFocused();
      await drag(4, -34);
      await expect(field).toHaveValue("6");
      await drag(42, 0, true);
      await expect(field).toHaveValue("6");
      await drag(-65, 0);
      await expect(field).toHaveValue("0");
      await field.tap();
      await expect(field).toBeFocused();
      await page.keyboard.type("60.125");
      await expect(field).toHaveValue("60.125");
    } finally {
      await client.detach();
    }
  });
});
