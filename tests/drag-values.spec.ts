import { expect, test, type Locator, type Page } from "@playwright/test";

async function pull(page: Page, from: Locator, bar: Locator, share: number) {
  // Adding a row lets the sheet grow, so wait until it has come to rest.
  let last = "";
  await expect
    .poll(async () => {
      const now = JSON.stringify(await bar.boundingBox());
      const still = now === last;
      last = now;
      return still;
    })
    .toBe(true);
  await from.hover();
  const grip = (await from.boundingBox())!;
  const box = (await bar.boundingBox())!;
  const y = grip.y + grip.height / 2;
  await page.mouse.move(grip.x + grip.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * share, y, { steps: 6 });
  await page.mouse.up();
}

test("鏡檢比例可拖色條，合計不超過 100，也能用鍵盤和輸入", async ({ page }) => {
  await page.goto("/tasks/nursery/check");
  await page.locator(".assignment-group button").first().click();
  const dialog = page.getByRole("dialog");
  const bar = dialog.locator(".ratio-bar");
  const percent = dialog.locator('input[name="percent"]');
  await dialog.locator('input[name="stage"]').fill("Z2");
  await expect(percent).toHaveValue("");
  await pull(page, dialog.getByRole("slider", { name: "Z2 比例" }), bar, 0.7);
  await expect(percent).toHaveValue("70");
  await dialog.getByRole("button", { name: "增加階段" }).click();
  await dialog.locator('input[name="stage"]').nth(1).fill("Z3");
  const second = dialog.getByRole("slider", { name: "Z3 比例" });
  await pull(page, second, bar, 1.2);
  await expect(percent.nth(1)).toHaveValue("30");
  await second.press("ArrowLeft");
  await expect(percent.nth(1)).toHaveValue("29");
  await percent.nth(1).fill("12.5");
  await expect(second).toHaveAttribute("aria-valuenow", "12.5");
  await expect(dialog.locator(".stage-guide output")).toHaveText("82.5%");
});

test("送檢待回報留在池位上方，點開直接補結果，回報後移出", async ({ page }) => {
  await page.goto("/tasks/grow/lab");
  await page.locator(".assignment-group button").first().click();
  const dialog = page.getByRole("dialog");
  const reference = "WAIT-" + Date.now();
  await dialog.locator('input[name="reference"]').fill(reference);
  await dialog.getByRole("button", { name: "WSSV" }).click();
  await dialog.getByRole("button", { name: "儲存紀錄" }).click();
  await expect(dialog).toHaveCount(0);
  const waiting = page.getByRole("region", { name: "待回報送檢" });
  const row = waiting.getByRole("button", { name: new RegExp(reference) });
  await expect(row).toContainText("今天送出");
  await page.goto("/work");
  await expect(page.locator("#station-tasks").getByText(/筆待回報/)).toBeVisible();
  await page.goto("/tasks/grow/lab");
  await row.click();
  await dialog.getByRole("button", { name: "陰性" }).click();
  await dialog.getByLabel("更正原因").fill("收到報告");
  await dialog.getByRole("button", { name: /儲存/ }).last().click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toHaveCount(0);
});
