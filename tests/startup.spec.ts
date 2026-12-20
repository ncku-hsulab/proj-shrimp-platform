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
