import { choose } from "./controls";
import { switchEast } from "./location";
import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("切換池況條件保留原圖，定位符合的池，清除不換頁", async ({ page }) => {
  await page.goto("/dashboard");
  for (const name of ["立體", "平面"]) {
    const mode = page.getByRole("button", { name, exact: true });
    await mode.tap();
    const open = page.locator(".brief-scope");
    await open.tap();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: /待追蹤/ }).tap();
    await expect(sheet).toHaveCount(0);
    await expect(mode).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".plan-pond[aria-pressed=true]")).toHaveAttribute(
      "data-match",
      "true",
    );
    await expect(page.locator('.plan-pond[data-match="false"]').first()).toHaveCSS(
      "opacity",
      "0.24",
    );
    await open.tap();
    await sheet.getByRole("button", { name: /全部池位/ }).tap();
    await expect(sheet).toHaveCount(0);
    await expect(page.locator(".plan-pond[data-match]")).toHaveCount(0);
    await expect(page.locator(".atlas-list")).toHaveCount(0);
  }
});
test("先調整多個條件，不移動清單、不發出中間查詢，取消保留原值", async ({ page }) => {
  const reads: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/v1/events?")) reads.push(r.url());
  });
  await page.goto("/records");
  const list = page.locator(".log-row").first();
  await expect(list).toBeVisible();
  await switchEast(page);
  await expect(page.locator(".log-row").first()).toContainText(/12|2-|6-/);
  const original = (await list.boundingBox())!.y;
  const initial = reads.length;
  const open = page.locator(".filter-toggle");
  const sheet = page.getByRole("dialog");
  await open.tap();
  await choose(sheet.getByLabel("池缸"), "12E-1");
  await choose(sheet.getByLabel("類別"), "water");
  expect((await list.boundingBox())!.y).toBeCloseTo(original);
  await page.touchscreen.tap(120, 20);
  await expect(sheet).toHaveCount(0);
  await open.tap();
  await expect(sheet.getByLabel("池缸")).toHaveAttribute("data-value", "");
  await choose(sheet.getByLabel("池缸"), "12E-1");
  await choose(sheet.getByLabel("類別"), "water");
  await expect(sheet.getByLabel("類別")).not.toContainText("種蝦");
  expect(reads).toHaveLength(initial);
  await sheet.getByRole("button", { name: "套用篩選" }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(list).toContainText("12E-1");
  expect(reads).toHaveLength(initial + 1);
});
for (const [path, name, option, index] of [
  ["/breeding", "篩選眼標", "性別", "F"],
  ["/transfers", "篩選交接單", "方向", "annan"],
] as const) {
  test(name + "由底部展開並保存條件", async ({ page }) => {
    await page.goto(path);
    await page.setViewportSize({ width: 320, height: 640 });
    const open = page.getByRole("button", { name });
    const sheet = page.getByRole("dialog", { name });
    await open.tap();
    await choose(sheet.getByRole("combobox", { name: option, exact: true }), index);
    const a = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(a.violations).toEqual([]);
    await sheet.getByRole("button", { name: "套用篩選" }).tap();
    await expect(sheet).toHaveCount(0);
    await expect(open).toHaveAttribute("data-filtered", "true");
    await open.tap();
    await expect(sheet.getByRole("combobox", { name: option, exact: true })).toHaveAttribute(
      "data-value",
      index,
    );
    await sheet.getByRole("button", { name: "清除條件" }).tap();
    await sheet.getByRole("button", { name: "套用篩選" }).tap();
    await expect(sheet).toHaveCount(0);
    await expect(open).toHaveAttribute("data-filtered", "false");
  });
}
