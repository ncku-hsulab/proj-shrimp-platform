import { expect, test } from "@playwright/test";

test("流程標題對應返回路徑，同頁切換階段不重播整頁", async ({ page }) => {
  await page.goto("/work");
  await page.getByRole("link", { name: "水質紀錄", exact: true }).click();
  await expect(page.locator(".route-trail [data-flow-label=work]")).toHaveText("作業流程");
  const stage = page.locator(".route-trail [data-flow-label=stage]");
  await expect(stage).toHaveText("育成");
  await stage.click();
  await expect(page).toHaveURL("/stages/grow");
  const flow = page.getByRole("group", { name: "標準養殖流程" });
  await expect(flow).toBeVisible();
  await page.evaluate(() => {
    const old = document.startViewTransition?.bind(document);
    document.documentElement.dataset.starts = "0";
    if (old)
      document.startViewTransition = (...args) => {
        document.documentElement.dataset.starts = String(
          Number(document.documentElement.dataset.starts) + 1,
        );
        return old(...args);
      };
  });
  await flow.getByRole("button", { name: "育苗", exact: true }).click();
  await expect(page).toHaveURL("/stages/nursery");
  const panel = page.locator("#station-tasks [data-flow-label=stage]").filter({ hasText: "育苗" });
  await panel.evaluate((el) => el.setAttribute("data-stable", "yes"));
  await flow.getByRole("button", { name: "育苗", exact: true }).dblclick();
  await expect(panel).toHaveAttribute("data-stable", "yes");
  await expect(page.locator("html")).toHaveAttribute("data-starts", "0");
  await expect(page.locator(".picker-surface")).toHaveCount(0);
});
