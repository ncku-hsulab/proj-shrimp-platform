import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });
test("來源查閱保留月份與零值，展開後可回到現行紀錄", async ({ page }) => {
  await page.route("**/api/v1/session", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), archive: true } });
  });
  await page.route("**/api/v1/archive/annan*", async (route) => {
    const search = new URL(route.request().url()).searchParams.get("search");
    const items =
      search && search !== "LR1"
        ? []
        : [
            {
              id: 1,
              day: "2026-02",
              pond: "LR1",
              kind: "秤重",
              fields: { 克: "0" },
              source: "範例表 · 第 7 列",
            },
          ];
    await route.fulfill({ json: { total: items.length, kinds: ["秤重"], ponds: ["LR1"], items } });
  });
  await page.goto("/records");
  const source = page.getByRole("group", { name: "紀錄來源" });
  await expect(source.getByRole("button", { name: "作業紀錄" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await source.getByRole("button", { name: "歷史原表" }).click();
  const search = page.getByRole("searchbox", { name: "搜尋歷史資料" });
  await search.fill("LR2");
  await expect(page.getByText("查無歷史資料")).toBeVisible();
  await search.fill("LR1");
  const row = page.locator(".archive-list .disclosure").first();
  await expect(row).toContainText("2026-02");
  await row.getByRole("button").click();
  await expect(row.locator("dd")).toHaveText("0");
  await expect(row).toContainText("第 7 列");
  await page.getByRole("button", { name: "作業紀錄", exact: true }).click();
  await expect(page.locator(".log-row").first()).toBeVisible();
  await page.getByRole("button", { name: "歷史原表", exact: true }).click();
  await expect(search).toHaveValue("LR1");
  for (const width of [961, 741, 390, 320]) {
    await page.setViewportSize({ width, height: 660 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
      .toBe(0);
    await expect(row.getByRole("button")).toBeInViewport();
  }
  await page
    .getByRole("group", { name: "原表日期精度" })
    .getByRole("button", { name: "日", exact: true })
    .click();
  await expect(page.getByRole("button", { name: "紀錄日期" })).toBeVisible();
});
