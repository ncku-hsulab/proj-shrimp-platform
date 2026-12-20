import { choose } from "./controls";
import { test, expect, type Page } from "@playwright/test";
import { switchEast } from "./location";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const code = "QA-ADD";
const edit = (page: Page) => page.getByRole("dialog", { name: code });
const row = (page: Page) =>
  page.locator(".material-list").getByRole("button", { name: new RegExp(code) });
test("登記時建品、用量獨立成筆，異動同步另一裝置，停用後保留歷史", async ({ page, context }) => {
  test.setTimeout(55000);
  await page.goto("/tasks/grow/additive");
  await switchEast(page);
  await page
    .locator(".assignment-list")
    .getByRole("button", { name: /^12E-1 / })
    .tap();
  const form = page.getByRole("dialog", { name: "添加劑用量" });
  await form.locator("[name=amount]").fill("1.5");
  await choose(form.locator(".choice-trigger[data-name=code]"), "create");
  const create = page.getByRole("dialog", { name: "新增品項" });
  await create.getByRole("button", { name: "編輯圖示" }).tap();
  await create.getByRole("button", { name: "藥罐" }).tap();
  await create.getByRole("button", { name: "松綠" }).tap();
  await create.getByLabel("圖示代號").fill("A1");
  await create.getByRole("button", { name: "編輯圖示" }).tap();
  await create.getByRole("textbox", { name: "品號" }).fill(code);
  await create.getByRole("textbox", { name: "品名" }).fill("示範添加劑");
  await choose(create.getByLabel("常用單位"), "mL");
  await create.getByRole("button", { name: "儲存品項" }).tap();
  await expect(create).toHaveCount(0);
  const units = page.getByRole("dialog", { name: /單位改為 mL/ });
  await expect(units).toContainText("1.5 g → 1.5 mL");
  await units.getByRole("button", { name: "沿用數字" }).tap();
  await expect(units).toHaveCount(0);
  await expect(form.locator("[name=amount]")).toHaveValue("1.5");
  await expect(form.locator("[name=unit]")).toHaveValue("mL");
  await expect(form.locator(".material-key[aria-pressed=true]")).toContainText(code);
  await form.locator("[name=lot]").fill("DEMO-X");
  await button(page, "儲存紀錄").tap();
  await expect(form).toHaveCount(0);
  await page.goto("/journal");
  await expect(page.locator(".journal-note").filter({ hasText: code })).toHaveCount(1);
  await page.locator(".journal-note").filter({ hasText: code }).tap();
  await expect(page.getByRole("dialog")).toContainText("DEMO-X");
  await page.goto("/materials");
  await button(page, "添加劑").tap();
  await expect(row(page).locator(".material-mark text")).toHaveText("A1");
  await row(page).tap();
  const second = await context.newPage();
  try {
    await second.goto("/materials");
    await button(second, "添加劑").tap();
    await expect(row(second)).toHaveCount(0);
    await switchEast(second);
    await button(second, "添加劑").tap();
    await row(second).tap();
    await edit(page).getByRole("textbox", { name: "品名" }).fill("修訂後名稱");
    await button(page, "儲存品項").tap();
    await expect(edit(page)).toHaveCount(0);
    await expect(row(page)).toContainText("修訂後名稱");
    await expect(edit(second).getByRole("alert")).toContainText("剛被更新", { timeout: 12000 });
    await expect(button(second, "儲存品項")).toBeDisabled();
    await button(second, "載入最新資料").tap();
    await expect(edit(second).getByRole("textbox", { name: "品名" })).toHaveValue("修訂後名稱");
    await edit(second).getByLabel("開放新作業選用").uncheck();
    await button(second, "儲存品項").tap();
    await expect(edit(second)).toHaveCount(0);
    await expect(button(second, "已停用")).toHaveAttribute("aria-pressed", "true");
    await expect(row(page)).toHaveCount(0);
    await row(second).tap();
    await button(second, "異動紀錄").tap();
    await expect(edit(second).locator(".material-history")).toContainText("示範添加劑");
    await expect(edit(second).locator(".material-history")).toContainText("第 3 版");
  } finally {
    await second.close();
  }
  await page.goto("/tasks/grow/additive");
  await page
    .locator(".assignment-list")
    .getByRole("button", { name: /^12E-1 / })
    .tap();
  await form.locator(".choice-trigger[data-name=code]").click();
  await expect(page.locator(".picker-surface")).toContainText("新增品項");
  await expect(page.locator(".picker-surface")).not.toContainText(code);
  await page.keyboard.press("Escape");
  await page.goto("/journal");
  await expect(page.locator(".journal-note").filter({ hasText: code })).toHaveCount(1);
});

test("添加劑換品先確認，產品批號不跟著用量移到另一品項", async ({ page }) => {
  await page.route("**/api/v1/additive", (route) =>
    route.fulfill({ status: 422, json: { detail: "測試保留草稿" } }),
  );
  await page.goto("/tasks/grow/additive");
  await page
    .locator(".assignment-list")
    .getByRole("button", { name: /^NR2-3 / })
    .tap();
  const form = page.getByRole("dialog", { name: "添加劑用量" });
  const lot = form.locator("[name=lot]");
  const amount = form.locator("[name=amount]");
  const chooseA = form.locator(".material-key").filter({ hasText: "A-01" });
  const chooseC = form.locator(".material-key").filter({ hasText: "C-01" });
  const review = page.getByRole("dialog").filter({ hasText: "清除原產品批號" });
  await lot.fill("A-LOT-221");
  await chooseA.tap();
  await expect(lot).toHaveValue("A-LOT-221");
  await chooseC.tap();
  await expect(review.getByRole("button", { name: "沿用數字" })).toHaveCount(0);
  await review.getByRole("button", { name: "取消" }).tap();
  await expect(review).toHaveCount(0);
  await expect(lot).toHaveValue("A-LOT-221");
  await expect(chooseA).toHaveAttribute("aria-pressed", "true");

  await amount.fill("2.5");
  await choose(form.getByRole("combobox", { name: "單位" }), "L");
  await button(page, "沿用數字").tap();
  await expect(form.locator("[name=unit]")).toHaveValue("L");
  await expect(lot).toHaveValue("A-LOT-221");

  await chooseC.tap();
  await review.getByRole("button", { name: "重新填寫" }).tap();
  await expect(lot).toHaveValue("");
  await expect(amount).toHaveValue("");
  await amount.fill("7");
  await lot.fill("C-LOT-42");
  await chooseA.tap();
  await review.getByRole("button", { name: "沿用數字" }).tap();
  await expect(amount).toHaveValue("7");
  await expect(lot).toHaveValue("");
  const submitted = page.waitForRequest("**/api/v1/additive");
  await button(page, "儲存紀錄").tap();
  const data = (await submitted).postDataJSON().data;
  expect(data).toMatchObject({ code: "A-01", amount: 7, unit: "mL" });
  expect(data).not.toHaveProperty("lot");
});
