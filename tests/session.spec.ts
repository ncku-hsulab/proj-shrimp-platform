import { expect, test, type Page, type Route } from "@playwright/test";

const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });

async function login(p: Page, key: string) {
  await p.getByLabel("存取金鑰").fill(key);
  await button(p, "登入").click();
  await expect(button(p, "匯出篩選結果")).toBeEnabled();
}

// Exercise the real ledger and CSV download against the isolated demo server.
// Only the local login response and the delayed first page are simulated.
async function ledger(p: Page, exportPage: (route: Route, key: string) => Promise<void>) {
  await p.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const key = req.headers().authorization?.replace(/^Bearer /, "") ?? "";
    const url = new URL(req.url());
    if (!key) return route.fulfill({ status: 401, body: "請先登入" });
    if (url.pathname === "/api/v1/session")
      return route.fulfill({ json: { name: key, role: "operator", demo: false } });
    if (url.pathname === "/api/v1/events" && url.searchParams.get("limit") === "300")
      return exportPage(route, key);
    return route.continue();
  });
  await p.goto("/records");
  await login(p, "first");
}

test("匯出中失去授權會立即離開工作區並移除既有作業", async ({ page }) => {
  await ledger(page, (route) => route.fulfill({ status: 401, body: "請先登入" }));
  await button(page, "匯出篩選結果").click();
  await expect(page.getByRole("heading", { name: "登入草蝦場務" })).toBeVisible();
  await expect(page.locator(".log-row")).toHaveCount(0);
  await login(page, "second");
  await expect(page.locator(".log-row").first()).toBeVisible();
});

test("切換帳號會取消舊匯出，下一位使用者不會接續前一份分頁", async ({ page }) => {
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  const pages: { key: string; before: string | null }[] = [];
  const downloads: string[] = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));
  await ledger(page, async (route, key) => {
    const before = new URL(route.request().url()).searchParams.get("before");
    pages.push({ key, before });
    if (key === "first") {
      await hold;
      return route.fulfill({ json: { items: [], next: "previous-account" } });
    }
    return route.continue();
  });
  const started = page.waitForRequest((r) => new URL(r.url()).searchParams.get("limit") === "300");
  await button(page, "匯出篩選結果").click();
  const old = await started;
  try {
    await page.getByRole("button", { name: /帳號與資料來源/ }).click();
    await button(page, "登出").click();
    await login(page, "second");
  } finally {
    release();
  }
  await old.response();
  const downloaded = page.waitForEvent("download");
  await button(page, "匯出篩選結果").click();
  const file = await downloaded;
  await file.delete();
  expect(downloads).toHaveLength(1);
  expect(pages.slice(0, 2)).toEqual([
    { key: "first", before: null },
    { key: "second", before: null },
  ]);
  expect(pages.some(({ before }) => before === "previous-account")).toBe(false);
});

test("鍵盤關閉量測視窗後，焦點回到開啟它的按鈕", async ({ page }) => {
  await page.goto("/dashboard");
  const edit = button(page, "測水質");
  await edit.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator('[name="temperature"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(edit).toBeFocused();
});
