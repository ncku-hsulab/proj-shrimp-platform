import { expect, test } from "@playwright/test";

test("切換階段時共用作業沿用原列，月記移到標題旁並帶入階段", async ({ page }) => {
  await page.goto("/work");
  const flow = page.getByRole("group", { name: "標準養殖流程" });
  const tasks = page.locator("#station-tasks");
  const water = tasks.getByRole("link", { name: "水質紀錄" });
  await water.evaluate((el) => el.setAttribute("data-kept", "yes"));
  const before = await tasks.getByRole("link", { name: "管理措施" }).boundingBox();
  await flow.getByRole("button", { name: "肥育", exact: true }).click();
  await expect(tasks.getByRole("link", { name: "肥育巡檢" })).toBeVisible();
  await expect(water).toHaveAttribute("data-kept", "yes");
  await flow.getByRole("button", { name: "催熟", exact: true }).click();
  await expect(tasks.getByRole("link", { name: "眼標與個體觀測" })).toBeVisible();
  await expect(water).toHaveAttribute("data-kept", "yes");
  expect(before).not.toBeNull();
  const centre = page.locator(".cycle-center");
  const settled = (await centre.textContent()) ?? "";
  await flow.getByRole("button", { name: "產卵", exact: true }).hover();
  // Passing over a stage changes neither the centre nor the list.
  await page.waitForTimeout(250);
  await expect(centre).toHaveText(settled);
  await expect(page.locator(".task-line")).toHaveCount(7);
  await page.mouse.move(2, 2);
  await tasks.getByRole("link", { name: "催熟月記" }).click();
  await expect(page).toHaveURL("/journal");
  await expect(page.getByLabel("記事池位")).toContainText("催熟");
});
