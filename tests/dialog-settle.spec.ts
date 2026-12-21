import { expect, test } from "@playwright/test";

test("盤點從載入到表單沿用同一底板，高度連續變化", async ({ page }) => {
  await page.route("**/api/v1/session", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), archive: true } });
  });
  await page.route("**/api/v1/board", async (route) => {
    const response = await route.fetch();
    const board = await response.json();
    for (const p of board.ponds)
      if (p.code === "NR1-4")
        Object.assign(p, {
          pendingInventory: true,
          status: "empty",
          cycleId: undefined,
          holdings: [],
        });
    await route.fulfill({ response, json: board });
  });
  let release!: () => void;
  const hold = new Promise<void>((done) => (release = done));
  await page.route("**/api/v1/archive/annan**", async (route) => {
    await hold;
    await route.fulfill({
      json: { items: [], kinds: [], ponds: [], total: 0 },
    });
  });
  await page.goto("/work");
  await page.getByRole("button", { name: /待盤點/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /NR1-4/ }).click();
  await expect(dialog.locator(".form-skeleton")).toBeVisible();
  await dialog.evaluate((el) => {
    el.dataset.same = "yes";
    const sample = () => {
      if (el.getAnimations().some((a) => a instanceof Animation && a.playState === "running"))
        el.dataset.grew = "yes";
      if (el.isConnected) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  release();
  await expect(dialog.getByRole("button", { name: "確認並開期" })).toBeVisible();
  await expect(dialog).toHaveAttribute("data-same", "yes");
  await expect(dialog).toHaveAttribute("data-grew", "yes");
  await dialog.getByRole("button", { name: "返回待盤點池位" }).click();
  await expect(dialog.getByRole("button", { name: "確認並開期" })).toHaveCount(0);
  await expect(dialog).toHaveAttribute("data-same", "yes");
});
