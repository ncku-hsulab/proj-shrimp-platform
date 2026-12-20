import { expect, test } from "@playwright/test";

function gate() {
  let resolve!: () => void;
  const promise = new Promise<void>((ready) => {
    resolve = ready;
  });
  return { promise, resolve };
}

test("慢速啟動時依登入與場務資料的實際進度提示", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const session = gate();
  const board = gate();
  await page.route("**/api/v1/session", async (route) => {
    await session.promise;
    await route.continue();
  });
  await page.route("**/api/v1/board", async (route) => {
    await board.promise;
    await route.continue();
  });
  const status = page.locator(".startup output");
  try {
    const shell = await page.goto("/");
    expect(await shell?.text()).toContain("正在啟動草蝦場務");
    await expect(status).toHaveText("正在確認登入狀態");
    session.resolve();
    await expect(status).toHaveText("正在讀取池位與批次");
    board.resolve();
    await expect(status).toHaveCount(0);
  } finally {
    session.resolve();
    board.resolve();
  }
});

test("進度逐列上移，池位資料回來才打勾，進站後不重播", async ({ page }) => {
  const board = gate();
  await page.route("**/api/v1/board", async (route) => {
    await board.promise;
    await route.continue();
  });
  const current = page.locator('.startup-window [data-active="true"]');
  const checks = page.locator(".startup-mark svg");
  try {
    await page.goto("/");
    await expect(current).toHaveText("池位與養殖批次");
    await expect(checks).toHaveCount(2);
    await expect
      .poll(() =>
        current.evaluate((row) => {
          const view = row.closest(".startup-window")!.getBoundingClientRect();
          const rect = row.getBoundingClientRect();
          return Math.abs((view.top + view.bottom - rect.top - rect.bottom) / 2);
        }),
      )
      .toBeLessThan(1);
    board.resolve();
    await expect(current).toHaveText("場務已就緒");
    await expect(current.locator("svg")).toHaveCount(1);
    await expect(page.locator(".startup")).toHaveCount(0);
    await page.getByRole("link", { name: "安南試驗場" }).click();
    await expect(page.getByRole("navigation", { name: "選擇入口" })).toBeVisible();
    await expect(page.locator(".startup")).toHaveCount(0);
  } finally {
    board.resolve();
  }
});
