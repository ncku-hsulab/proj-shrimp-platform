import { expect, test } from "@playwright/test";

test("鏡檢分開顯示死亡、畸形與未測，切回同池繼續，放棄前可保留", async ({ page }) => {
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") writes.push(r.url());
  });
  await page.goto("/tasks/nursery/check");
  await page.locator('.assignment-pond [data-pond="LR1"]').click();
  const dialog = page.getByRole("dialog");
  const input = (name: string) => dialog.locator('input[name="' + name + '"]');
  const counts = dialog.locator(".specimen-count");
  await input("dead").press("ArrowUp");
  await expect(input("dead")).toHaveValue("");
  await input("sampleCount").fill("50");
  await input("dead").fill("0");
  await expect(counts).toHaveText("樣本死亡比例 0%");
  await input("deformed").fill("2");
  await expect(counts).toContainText("樣本畸形比例 4%");
  await input("sampleCount").fill("0");
  await expect(counts).toContainText("畸形尾數超過樣本尾數");
  await expect(counts).not.toContainText("%");
  await dialog.getByRole("button", { name: "儲存紀錄" }).click();
  await expect(dialog.getByRole("alert")).toContainText("畸形尾數超過樣本尾數");
  await input("sampleCount").fill("50");
  const pl = dialog.getByRole("button", { name: "PL", exact: true });
  await pl.click();
  await expect(input("stage")).toBeFocused();
  await page.keyboard.type("12");
  await pl.click();
  await expect(input("stage")).toHaveValue("PL12");
  await input("percent").fill("60");
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("searchbox").fill("LR2");
  const trigger = page.getByRole("button", { name: "草稿 1" });
  await trigger.click();
  await page.getByRole("button", { name: /放棄草稿 LR1/ }).click();
  await page.getByRole("button", { name: "保留", exact: true }).click();
  await page.getByRole("button", { name: /LR1.*繼續填寫/ }).click();
  await expect(input("dead")).toHaveValue("0");
  await expect(input("deformed")).toHaveValue("2");
  await expect(input("percent")).toHaveValue("60");
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await trigger.click();
  await page.getByRole("button", { name: /放棄草稿 LR1/ }).click();
  await page.getByRole("button", { name: "確定放棄" }).click();
  await expect(trigger).toHaveCount(0);
  await expect(page.getByRole("searchbox")).toBeFocused();
  expect(writes).toEqual([]);
});

test.describe("窄螢幕的未完成作業", () => {
  test.use({ viewport: { width: 320, height: 680 }, isMobile: true, hasTouch: true });
  for (const [task, pond] of [
    ["finish/tag", "MT1-2"],
    ["mature/weigh", "M1"],
    ["grow/water", "NR2-3"],
  ]) {
    test(task + " 可找回草稿，Esc 只關選單，放棄後不再帶值", async ({ page }) => {
      await page.goto("/tasks/" + task);
      const row = page
        .locator(".assignment-list button")
        .filter({ has: page.locator('[data-pond="' + pond + '"]') })
        .first();
      await row.tap();
      const dialog = page.getByRole("dialog");
      const water = task === "grow/water";
      const field = water
        ? dialog.locator('input[name="temperature"]')
        : task === "finish/tag"
          ? dialog.getByPlaceholder("輸入眼標編號")
          : dialog.locator("textarea");
      const value = water ? "27" : "續填測試";
      await field.fill(value);
      await field.blur();
      await dialog.getByRole("button", { name: water ? "取消" : "稍後繼續", exact: true }).tap();
      await expect(dialog).toHaveCount(0);
      const trigger = page.locator(".draft-count");
      await trigger.tap();
      await expect(page.locator(".draft-resume")).toBeInViewport({ ratio: 1 });
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
      await trigger.tap();
      await page.locator(".draft-resume").tap();
      await expect(field).toHaveValue(value);
      await dialog.getByRole("button", { name: water ? "取消" : "稍後繼續", exact: true }).tap();
      await expect(dialog).toHaveCount(0);
      await trigger.tap();
      await page.getByRole("button", { name: /放棄草稿 / }).tap();
      await page.getByRole("button", { name: "確定放棄" }).tap();
      await expect(trigger).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      await row.tap();
      await expect(field).toHaveValue("");
    });
  }
});

test("同一來源的跨場送出與留種草稿各自保留，放棄一筆不影響另一池", async ({ page }) => {
  await page.goto("/tasks/dispatch/send");
  const dialog = page.getByRole("dialog");
  for (const code of ["LR1", "LR2"]) {
    await page.locator('.assignment-pond [data-pond="' + code + '"]').click();
    await dialog.locator("input[name=count]").fill(code === "LR1" ? "15" : "23");
    await dialog.getByRole("button", { name: "取消", exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }
  const trigger = page.locator(".draft-count");
  await expect(trigger).toHaveText("草稿 2");
  const changeTask = async (name: string) => {
    await page.getByRole("link", { name: "作業流程", exact: true }).last().click();
    await page.getByRole("button", { name: "移出", exact: true }).click();
    await page.locator("#station-tasks").getByRole("link", { name }).click();
    await expect(page.locator(".assignment-pond").first()).toBeVisible();
  };
  await changeTask("場內留種");
  await expect(trigger).toHaveCount(0);
  await changeTask("跨場送出");
  await trigger.click();
  await page.getByRole("button", { name: /放棄草稿 LR1/ }).click();
  await expect(page.getByRole("button", { name: "保留", exact: true })).toBeFocused();
  await page.getByRole("button", { name: "確定放棄" }).click();
  await expect(trigger).toHaveText("草稿 1");
  await page.getByRole("button", { name: /LR2.*繼續填寫/ }).click();
  await expect(dialog.locator("input[name=count]")).toHaveValue("23");
});

test("重新整理後草稿仍在，可從流程頁續填，登出後清除", async ({ page, context }) => {
  await page.goto("/tasks/nursery/water");
  const dialog = page.getByRole("dialog");
  const temperature = dialog.locator('input[name="temperature"]');
  await page.locator('.assignment-pond [data-pond="LR2"]').click();
  await temperature.fill("26.3");
  await page.reload();
  await expect(page.locator(".draft-count")).toHaveText("草稿 1");
  await page.goto("/work");
  await page.locator(".draft-count").click();
  await page.getByRole("button", { name: /LR2.*繼續填寫/ }).click();
  await expect(temperature).toHaveValue("26.3");
  await context.setOffline(true);
  await dialog.getByRole("button", { name: "儲存紀錄" }).click();
  await expect(dialog.getByRole("alert")).toContainText("無法連線");
  await context.setOffline(false);
  await expect(page.getByText("連線恢復，有 1 筆草稿尚未送出")).toBeVisible();
  await dialog.getByRole("button", { name: "儲存紀錄" }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.locator("h1")).toBeVisible();
  await expect(page.locator(".draft-count")).toHaveCount(0);
});
