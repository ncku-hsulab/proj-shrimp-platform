import { test, expect, type Page } from "@playwright/test";
import { choose } from "./controls";

const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
async function openTask(page: Page, kind: string) {
  await page.goto("/tasks/grow/" + kind);
  await page
    .locator(".assignment-list")
    .getByRole("button", { name: /^NR2-3 / })
    .click();
  await expect(page.locator(".dialog")).toHaveCSS("transform", "none");
}

test("一口氣輸入時間與秤重，依序前進、即時計算，水色可選也可自訂", async ({ page }) => {
  const submitted: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") submitted.push(r.url());
  });
  await openTask(page, "sample");
  const weight = page.locator('[name="totalWeightG"]');
  await weight.fill("63.5");
  await weight.press("Enter");
  await expect(page.locator('[name="sampleCount"]')).toBeFocused();
  await page.keyboard.type("5");
  await expect(page.locator(".sample-mass output strong")).toHaveText("12.7");
  await button(page, "母").click();
  await expect(page.locator('input[name="sex"]')).toHaveValue("female");
  await page.locator(".time-trigger").click();
  const hour = page.getByRole("spinbutton", { name: "小時" });
  const minute = page.getByRole("spinbutton", { name: "分鐘" });
  await hour.focus();
  await page.keyboard.type("1929");
  await expect(hour).toHaveAttribute("aria-valuenow", "19");
  await expect(minute).toBeFocused();
  await expect(minute).toHaveAttribute("aria-valuenow", "29");
  await page.keyboard.press("ArrowLeft");
  await expect(hour).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(hour).toHaveCount(0);
  await openTask(page, "water");
  await page.locator('[name="temperature"]').fill("27.2");
  await page.keyboard.press("Enter");
  await expect(page.locator('input[name="ph"]')).toBeFocused();
  await button(page, "淡綠色").click();
  const color = page.locator("input[name=color]");
  await expect(color).toHaveValue("淡綠色");
  await button(page, "淡綠色").click();
  await expect(color).toHaveValue("");
  await button(page, "自訂").click();
  await expect(color).toBeFocused();
  await color.fill("黃綠色");
  await button(page, "茶褐色").click();
  await expect(color).toHaveValue("茶褐色");
  await expect(color).toBeHidden();
  expect(submitted).toEqual([]);
});

test.describe("手機登記", () => {
  test.use({ viewport: { width: 390, height: 812 }, isMobile: true, hasTouch: true });
  test("換料、換單位先核對數量，跨夜、混料與實投的零正確送出", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-18T01:10:00+08:00"));
    await page.route("**/api/v1/feed", (route) =>
      route.fulfill({ status: 422, json: { message: "測試送出內容" } }),
    );
    await openTask(page, "feed");
    await page.getByRole("checkbox", { name: /跨夜投餵/ }).check();
    await expect(page.locator(".shift-toggle")).toContainText("12/17");
    const first = page.locator(".feed-station");
    const keys = first.locator(".feed-shelf .material-key");
    await expect(keys.first()).toHaveAccessibleName("育成 3 號");
    await button(page, "育成 2 號").tap();
    const offered = first.locator("[name=offered]");
    await offered.fill("120.5");
    await button(page, "增加實投量").tap();
    await expect(offered).toHaveValue("121.5");
    await button(page, "更換餌料").tap();
    await button(page, "育成 3 號").tap();
    const confirm = page.getByRole("dialog", { name: /換料後/ });
    await confirm.getByRole("button", { name: "取消" }).tap();
    await expect(confirm).toHaveCount(0);
    await button(page, "返回").tap();
    await expect(first.locator(".feed-selected strong")).toHaveText("育成 2 號");
    await button(page, "更換餌料").tap();
    await button(page, "育成 3 號").tap();
    await button(page, "保留用量").tap();
    await expect(confirm).toHaveCount(0);
    await expect(first.locator(".feed-selected strong")).toHaveText("育成 3 號");
    await expect(offered).toHaveValue("121.5");
    await choose(first.getByRole("combobox", { name: "單位" }), "kg");
    const units = page.getByRole("dialog", { name: /單位改為/ });
    await expect(units).toContainText("121.5 g → 121.5 kg");
    await button(page, "重新填寫").tap();
    await expect(units).toHaveCount(0);
    await expect(offered).toHaveValue("");
    await offered.fill("0.128");
    await button(page, "完成此項").tap();
    await button(page, "加入混料").tap();
    const second = page.locator(".feed-station");
    await expect(second.locator(".material-key").first()).toBeFocused();
    await expect(second.locator(".feed-shelf")).toBeInViewport({ ratio: 0.99 });
    await expect(second.getByRole("button", { name: "育成 3 號" })).toHaveCount(0);
    await second.locator(".material-key").first().tap();
    await second.locator("[name=offered]").fill("0");
    await button(page, "完成此項").tap();
    const rows = page.locator(".feed-summary");
    await expect(rows).toHaveCount(2);
    await expect(page.locator("[name=offered]")).toHaveCount(0);
    await button(page, "移除餌料 1").tap();
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("0 g");
    await button(page, "復原").tap();
    await expect(rows.first()).toContainText("0.128 kg");
    await expect(rows.nth(1)).toContainText("0 g");
    const sent = page.waitForRequest(
      (r) => r.method() === "POST" && r.url().endsWith("/api/v1/feed"),
    );
    await button(page, "儲存紀錄").tap();
    const request = await sent;
    expect(request.postDataJSON()).toMatchObject({
      entry: { pond: "NR2-3", at: "2026-12-18T01:10:00+08:00" },
      data: {
        mode: "meal",
        day: "2026-12-17",
        lines: [
          { code: "育成 3 號", unit: "kg", offered: 0.128 },
          { code: "育成 2 號", unit: "g", offered: 0 },
        ],
      },
    });
    expect(request.postData()).not.toContain("localKey");
  });
  test("必填漏填時提示選擇餌料，手輸料號可回到圖示選擇", async ({ page }) => {
    await openTask(page, "feed");
    await button(page, "儲存紀錄").tap();
    await expect(page.getByRole("alert")).toContainText("請選擇餌料");
    await button(page, "手動輸入料號").tap();
    const free = page.locator("input[name=code]");
    await expect(free).toBeVisible();
    await free.fill("QA-01");
    await button(page, "從品項選取").tap();
    await button(page, "育成 2 號").tap();
    await expect(page.locator(".feed-selected strong")).toHaveText("育成 2 號");
    await expect(
      page.locator(
        "select, datalist, input[type=date], input[type=time], input[type=datetime-local]",
      ),
    ).toHaveCount(0);
  });
});

test.describe("小螢幕快速登記", () => {
  test.use({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  test("pH 兩種輸入可切回，進階量測主動露出，空白不會產生讀值", async ({ page }) => {
    await openTask(page, "water");
    const quality = page.getByRole("combobox", { name: "pH 記錄方式" });
    const ph = page.locator("[name=ph]");
    const min = page.locator("[name=phMin]");
    const max = page.locator("[name=phMax]");
    await ph.press("ArrowUp");
    await expect(ph).toHaveValue("");
    await ph.fill("7.34");
    await ph.press("ArrowUp");
    await expect(ph).toHaveValue("7.35");
    await choose(quality, "range");
    await min.fill("7.08");
    await min.press("Enter");
    await expect(max).toBeFocused();
    await max.fill("6.9");
    await expect(page.getByRole("alert")).toContainText("下限不能高於上限");
    await max.fill("7.96");
    await choose(quality, "single");
    await expect(ph).toHaveValue("7.35");
    await choose(quality, "range");
    await expect(min).toHaveValue("7.08");
    await expect(max).toHaveValue("7.96");
    await button(page, "其他檢測").tap();
    await expect(page.locator("[name=tan]")).toBeInViewport({ ratio: 0.99 });
    await expect(button(page, "其他檢測")).toBeInViewport({ ratio: 0.99 });
  });
  for (const [site, code] of [
    ["annan", "NR2-3"],
    ["hualien", "12B-1"],
  ]) {
    test(site + " 混料在窄螢幕展開後可以直接填寫，空值沒有偽勾選", async ({ page }) => {
      await page.addInitScript((site) => sessionStorage.setItem("field.location", site), site);
      await page.goto("/tasks/grow/feed");
      await page
        .locator(".assignment-list")
        .getByRole("button", { name: new RegExp("^" + code + " ") })
        .tap();
      await expect(page.locator(".dialog")).toHaveCSS("transform", "none");
      if (site === "annan") await page.locator(".material-key").first().tap();
      else await expect(page.locator(".feed-hero")).toContainText("秤重料號");
      await page.locator("input[name=offered]").fill("1234.56");
      await button(page, "完成此項").tap();
      await button(page, "加入混料").tap();
      await expect(page.locator(".feed-shelf .material-key").first()).toBeInViewport({
        ratio: 0.99,
      });
      await expect(page.locator("input[name=offered]")).toHaveCount(0);
      await expect(page.locator(".feed-shelf")).not.toContainText("選擇品項");
      await page.locator(".feed-shelf .material-key").first().tap();
      await expect(page.locator(".feed-portion")).toHaveCount(1);
      await expect(page.locator("input[name=offered]")).toBeInViewport({ ratio: 0.99 });
      await expect(page.locator("input[name=offered]")).toHaveValue("");
    });
  }
});
