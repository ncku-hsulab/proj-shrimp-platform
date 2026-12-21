import { expect, test } from "@playwright/test";

test("逐池登記存檔後同一底板接下一池，流程圖更新今日進度", async ({ page }) => {
  await page.goto("/stages/nursery");
  const water = page.locator("#station-tasks").getByRole("link", { name: /水質紀錄/ });
  const count = async () => Number(/(\d+) \/ \d+/.exec((await water.textContent()) ?? "")?.[1]);
  await expect(water).toContainText(/\d+ \/ \d+/);
  const before = await count();
  await water.click();
  const cards = page.locator(".assignment-list button");
  await expect(cards.first()).toBeVisible();
  await cards.first().click();
  const dialog = page.getByRole("dialog");
  const next = dialog.getByRole("button", { name: /儲存，接/ });
  const target = (await next.innerText()).replace(/儲存，接\s*/, "").trim();
  // An invalid form stays on this pond and must not skip ahead.
  await next.click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.locator('input[name="temperature"]').fill("26.5");
  await next.click();
  await expect(dialog).toContainText("預苗區 · " + target);
  await expect(dialog.locator('input[name="temperature"]')).toHaveValue("");
  await expect(dialog.locator('input[name="temperature"]')).toBeFocused();
  await dialog.locator('input[name="temperature"]').fill("26.8");
  await dialog.getByRole("button", { name: "儲存紀錄" }).click();
  await expect(dialog).toHaveCount(0);
  await page.goto("/stages/nursery");
  await expect.poll(count).toBeGreaterThan(before);
});

test("移池與收成逐池決定，不提供接下一池", async ({ page }) => {
  await page.goto("/tasks/dispatch/retain");
  await page.locator(".assignment-list button").first().click();
  await expect(page.getByRole("button", { name: "儲存紀錄" })).toBeVisible();
  await expect(page.getByRole("button", { name: /儲存，接/ })).toHaveCount(0);
});

test("今日進度不會讓流程頁出現橫向捲動", async ({ page }) => {
  await page.goto("/work");
  await expect(page.locator(".task-progress").first()).toBeAttached();
  const spare = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(spare).toBe(0);
});
