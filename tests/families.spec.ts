import { expect, test, type Page } from "@playwright/test";
import { visit } from "./location";

async function openBatch(page: Page) {
  const term = page.getByPlaceholder("批次、眼標、基因或池號");
  await term.fill("A017_示範01");
  await page.locator(".family-row").click();
  const sheet = page.getByRole("dialog", { name: "A017_示範01" });
  await expect(sheet.locator('input[name="genes"]')).toBeEditable();
  return sheet;
}
test("兩場共用家系，異動即時同步並保留異地尚未送出的草稿，查詢端只能看歷史", async ({
  page,
  context,
}) => {
  const east = await context.newPage();
  await east.setViewportSize({ width: 320, height: 640 });
  await east.addInitScript(() => sessionStorage.setItem("field.location", "hualien"));
  await Promise.all([page.goto("/families"), east.goto("/families")]);
  await expect(east.locator(".site-caption")).toHaveText("花蓮場");
  const [a, b] = await Promise.all([openBatch(page), openBatch(east)]);
  await expect(b.locator(".current-batch-ponds")).toContainText("12E-1");
  await expect(a.locator(".current-batch-ponds")).toContainText("NR2-3");
  const submit = b.getByRole("button", { name: "儲存異動" });
  await expect(submit).toBeInViewport({ ratio: 0.98 });
  expect(await b.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await b.locator('[name="genes"]').fill("花蓮核對中");
  await b.locator('[name="reason"]').fill("確認眼標");
  await a.locator('[name="genes"]').fill("F4-測試分群");
  await a.locator('[name="reason"]').fill("示範檢測結果");
  await a.getByRole("button", { name: "儲存異動" }).click();
  await expect(a).toHaveCount(0);
  await expect(b.getByRole("alert")).toContainText("載入最新資料");
  await expect(b.locator('[name="genes"]')).toHaveValue("花蓮核對中");
  await expect(submit).toBeDisabled();
  await b.getByRole("button", { name: "載入最新資料" }).click();
  await expect(b.locator('[name="genes"]')).toHaveValue("F4-測試分群");
  await expect(b.locator('[name="reason"]')).toHaveValue("");
  await b.locator("summary").click();
  await expect(b.locator(".family-history")).toContainText("示範檢測結果");
  await expect(b.locator(".family-history")).toContainText("原始登記");
  await b.getByRole("button", { name: "追溯批次" }).click();
  await expect(east).toHaveURL("/batches");
  await east.locator(".trace-identity > summary").click();
  await expect(east.locator(".trace-identity")).toContainText("F4-測試分群");
  await east.locator(".family-history summary").click();
  await expect(east.locator(".family-history")).toContainText("示範檢測結果");
  await expect(east.locator(".family-form,.work-menu")).toHaveCount(0);
  await east.close();
  await visit(page, "/dashboard");
  await page.getByRole("button", { name: /在池批次/ }).click();
  const holding = page.locator(".current-lot").filter({ hasText: "A017_示範01" });
  await expect(holding).toContainText("F4-測試分群");
  await expect(holding).toContainText("首次入池");
  await expect(holding).toContainText("1,260 尾");
  await expect(page.getByRole("button", { name: "測水質" })).toHaveCount(0);
});
