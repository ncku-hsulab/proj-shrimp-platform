import { expect, test } from "@playwright/test";

test.describe("手機現場表單", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("肥育巡檢按鍵計數，未計數與 0 分開，公母不符會提醒", async ({ page }) => {
    await page.goto("/tasks/finish/checklist");
    await page.locator(".assignment-list button").first().tap();
    const dialog = page.getByRole("dialog");
    const input = (name: string) => dialog.locator('input[name="' + name + '"]');
    const press = (name: string) => dialog.getByRole("button", { name, exact: true }).tap();
    await expect(input("deaths")).toHaveValue("");
    await press("死亡記為 0");
    await expect(input("deaths")).toHaveValue("0");
    await expect(dialog.getByRole("button", { name: "減少死亡" })).toBeDisabled();
    await press("增加母蝦");
    await press("增加母蝦");
    await press("增加公蝦");
    await press("填入在池數");
    await expect(input("count")).toHaveValue("3");
    await expect(dialog.getByText("公母合計相符")).toBeVisible();
    await press("增加在池");
    await expect(dialog.locator(".inspection-balance")).toContainText("差 1 隻");
    for (const key of await dialog.locator(".tally-keys button").all()) {
      const box = await key.boundingBox();
      expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
    }
    const sent = page.waitForRequest((r) => r.method() === "POST");
    await press("儲存紀錄");
    const { inspection } = (await sent).postDataJSON().data;
    expect(inspection).toMatchObject({ count: 4, femaleCount: 2, maleCount: 1, deaths: 0 });
    expect(inspection).not.toHaveProperty("molts");
  });

  test("鏡檢分步填寫，錯誤會帶回所在步驟", async ({ page }) => {
    await page.goto("/tasks/nursery/check");
    await page.locator(".assignment-list button").first().tap();
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator('input[name="stage"]')).toBeHidden();
    await dialog.locator('input[name="sampleCount"]').fill("1.5");
    await dialog.getByRole("button", { name: /發育階段/ }).tap();
    await dialog.getByRole("button", { name: "PL", exact: true }).tap();
    await dialog.locator('input[name="stage"]').fill("PL12");
    await dialog.getByRole("button", { name: "全部都是 PL12" }).tap();
    await expect(dialog.locator('input[name="percent"]')).toHaveValue("100");
    await dialog.getByRole("button", { name: "儲存紀錄" }).tap();
    await expect(dialog.locator('input[name="sampleCount"]')).toBeVisible();
    await dialog.locator('input[name="sampleCount"]').fill("30");
    await dialog.getByRole("button", { name: "儲存紀錄" }).tap();
    await expect(dialog).toHaveCount(0);
  });
});

test("管理措施點選後寫入記事，再點取消", async ({ page }) => {
  await page.goto("/tasks/grow/journal");
  await page.locator(".assignment-list button").first().click();
  const dialog = page.getByRole("dialog");
  const text = dialog.locator('textarea[name="text"]');
  const tile = (name: string) => dialog.locator(".measures").getByRole("button", { name });
  await tile("減料").click();
  await tile("換水").click();
  await expect(text).toHaveValue("減料、換水");
  await expect(dialog.locator('[name="waterChangePercent"]').first()).toBeAttached();
  await tile("減料").click();
  await expect(text).toHaveValue("換水");
});

test("秤重對照上次均重，變輕時提醒但仍由人決定", async ({ page }) => {
  await page.goto("/tasks/grow/sample");
  await page.locator('.assignment-list button:has([data-pond="NR2-3"])').click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".sample-last")).toContainText("上次");
  await dialog.locator('input[name="totalWeightG"]').fill("20");
  await dialog.locator('input[name="sampleCount"]').fill("10");
  await expect(dialog.getByText(/比上次輕/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "儲存紀錄" })).toBeEnabled();
});
