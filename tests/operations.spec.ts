import { choose, pickDate } from "./controls";
import { switchEast, visit, enter } from "./location";
import { unzipSync, strFromU8 } from "fflate";
import { test, expect, type Page, type Locator } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import type { Board, Event } from "../apps/dashboard/src/api/types";

const button = (root: Page | Locator, name: string) =>
  root.getByRole("button", { name, exact: true });
const pond = (page: Page, code: string) => page.locator('[data-pond-code="' + code + '"]');
const dialog = (page: Page) => page.getByRole("dialog").last();
const heading = (page: Page, code: string) =>
  page.getByRole("heading", { name: code, exact: true });
const close = async (page: Page, name = "取消") => {
  await button(dialog(page), name).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
};
async function board(page: Page): Promise<Board> {
  const res = await page.request.get("/api/v1/board");
  expect(res.ok()).toBeTruthy();
  return res.json();
}
async function checkA11y(page: Page) {
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".dialog, .dialog-veil")].every(
      (node) => getComputedStyle(node).opacity === "1",
    ),
  );
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".bar-tabs")].every((tabs) =>
      tabs
        .getAnimations({ subtree: true })
        .every((animation) => !(animation instanceof CSSTransition)),
    ),
  );
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(report.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
}
test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((e) => e.message)).toEqual([]);
});

test("場域圖切換、鍵盤操作及回頁保留選池，不重取新鮮資料", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/api/v1/")) requests.push(path);
  });
  await page.goto("/dashboard");
  await expect(page.locator("[data-pond-code]")).toHaveCount(72);
  await expect(heading(page, "NR2-3")).toBeVisible();
  await expect(page.locator(".trend-value")).toBeVisible();
  await checkA11y(page);
  const previous = requests.slice();
  await visit(page, "/records");
  await expect(page.locator(".log-row").first()).toBeVisible();
  await visit(page, "/dashboard");
  await expect(page.locator(".trend-value")).toBeVisible();
  expect(requests.filter((k) => previous.includes(k))).toEqual(previous);
  await pond(page, "NR2-4").focus();
  await page.keyboard.press("Enter");
  await expect(heading(page, "NR2-4")).toBeVisible();
  await enter(page, "browse", "花蓮場");
  await expect(page.locator("[data-pond-code]")).toHaveCount(20);
  await expect(heading(page, "12E-1")).toBeVisible();
  await enter(page, "browse", "安南試驗場");
  await expect(heading(page, "NR2-4")).toBeVisible();
});

test("虛擬列表逐頁讀取，保留捲動位置、查詢條件與快取", async ({ page }) => {
  let count = 0;
  page.on("request", (r) => {
    // The workflow page reads open lab samples on its own.
    if (r.url().includes("/api/v1/events") && !r.url().includes("awaitingResult")) count++;
  });
  await page.goto("/records");
  const win = page.locator(".log-window");
  const rows = page.locator(".log-row");
  await expect(rows.first()).toBeVisible();
  await win.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect.poll(() => count).toBeGreaterThan(1);
  await expect(page.locator(".log-meta output")).toHaveText(/已載入/);
  expect(await rows.count()).toBeLessThan(45);
  await win.evaluate((el) => {
    el.scrollTop = 1120;
  });
  await expect.poll(() => win.evaluate((el) => el.scrollTop)).toBe(1120);
  const requests = count;
  await visit(page, "/dashboard");
  await expect(heading(page, "NR2-3")).toBeVisible();
  await visit(page, "/records");
  await expect.poll(() => win.evaluate((el) => el.scrollTop)).toBe(1120);
  expect(count).toBe(requests);
  const search = page.getByPlaceholder("池號、家系、批次或內容");
  await search.fill("NR2-3");
  await expect(rows.first().locator("strong")).toHaveText("NR2-3");
  await expect.poll(() => win.evaluate((el) => el.scrollTop)).toBe(0);
  await visit(page, "/batches");
  await expect(heading(page, "群體去向")).toBeVisible();
  await checkA11y(page);
  await visit(page, "/records");
  await expect(search).toHaveValue("NR2-3");
});

test("水質草稿跨頁、寫入、原始照片與訂正鏈", async ({ page }) => {
  await page.goto("/ponds");
  await button(page, "測水質").click();
  const dlg = dialog(page);
  const temperature = dlg.locator('[name="temperature"]');
  await temperature.fill("26.48");
  await dlg.getByLabel("備註").fill("現地複測 E2E");
  await close(page);
  await visit(page, "/reports");
  await expect(heading(page, "養殖趨勢")).toBeVisible();
  await visit(page, "/ponds");
  await button(page, "測水質").click();
  await expect(temperature).toHaveValue("26.48");
  await button(dlg, "儲存紀錄").click();
  await expect(dlg).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".readings strong").first()).toHaveText("26.48");
  await visit(page, "/records");
  const record = page.locator(".log-row").filter({ hasText: "現地複測 E2E" });
  await record.first().click();
  await dlg.getByRole("button", { name: /作業照片/ }).click();
  const bytes = await page.screenshot({ clip: { x: 15, y: 15, width: 100, height: 80 } });
  await choose(dlg.getByLabel("拍攝視角"), "top");
  await dlg.getByLabel("照片註解").fill("合成測試影像");
  await dlg
    .locator('input[type="file"]')
    .setInputFiles({ name: "test.png", mimeType: "image/png", buffer: bytes });
  await button(dlg, "附加照片").click();
  await dlg.getByRole("button", { name: /檢視上方照片/ }).click();
  const image = dlg.getByRole("img", { name: "合成測試影像" });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((e) => (e as HTMLImageElement).naturalWidth)).toBe(100);
  await button(dlg, "更正紀錄").click();
  await temperature.fill("25.6");
  await dlg.getByLabel("更正原因").fill("核對溫度計 E2E");
  await button(dlg, "儲存更正").click();
  await expect(dlg).toHaveCount(0);
  await expect(page.locator(".log-row").filter({ hasText: "核對溫度計 E2E" })).toHaveCount(1);
  await expect(record).toHaveCount(0);
  await button(page, "篩選").click();
  await page.getByLabel("含更正前版本").check();
  await button(page, "套用篩選").click();
  await expect(record).toHaveCount(1);
  await record.click();
  await expect(dlg.getByText(/已被更正/)).toBeVisible();
  await dlg.getByRole("button", { name: /作業照片/ }).click();
  await expect(dlg.getByRole("button", { name: /檢視上方照片/ })).toBeVisible();
  await expect(button(dlg, "附加照片")).toHaveCount(0);
});

test("兩位人員同時新增，過期表單需核對才可重送", async ({ page, context }) => {
  const other = await context.newPage();
  await Promise.all([page.goto("/ponds"), other.goto("/ponds")]);
  for (const [p, value] of [
    [page, "7.52"],
    [other, "7.62"],
  ] as const) {
    await button(p, "測水質").click();
    await dialog(p).locator('[name="ph"]').fill(value);
    await dialog(p)
      .getByLabel("備註")
      .fill("併發測試 " + value);
  }
  await button(dialog(page), "儲存紀錄").click();
  await expect(dialog(page)).toHaveCount(0);
  const response = other.waitForResponse(
    (r) => r.url().endsWith("/water") && r.request().method() === "POST",
  );
  await button(dialog(other), "儲存紀錄").click();
  expect((await response).status()).toBe(409);
  await expect(dialog(other).locator('[name="ph"]')).toHaveValue("7.62");
  await button(dialog(other), "已核對，使用最新版本").click();
  await expect(dialog(other).locator('[name="ph"]')).toHaveValue("7.62");
  await button(dialog(other), "儲存紀錄").click();
  await expect(dialog(other)).toHaveCount(0);
  const list = await page.request.get("/api/v1/events?pond=NR2-3");
  const events: { items: Event[] } = await list.json();
  expect(events.items.filter((x) => x.note?.startsWith("併發測試 "))).toHaveLength(2);
  await other.close();
});

test("批次巡池一次寫入兩池，保留零值", async ({ page }) => {
  await page.goto("/ponds");
  await button(page, "批次巡池").click();
  const dlg = dialog(page);
  await dlg.getByLabel("NR2-1 水溫").fill("27.9");
  await dlg.getByLabel("NR2-2 水溫").fill("0");
  await button(dlg, "核對 2 池").click();
  await expect(button(dlg, "確認送出")).toBeVisible();
  for (const check of await dlg.getByRole("checkbox", { name: /另記一筆/ }).all()) {
    await check.check();
  }
  await button(dlg, "確認送出").click();
  await button(dlg, "再按一次送出").click();
  await expect(dlg).toHaveCount(0);
  const data = await board(page);
  expect(data.ponds.find((p) => p.code === "NR2-1")?.water?.temperature).toBe(27.9);
  expect(data.ponds.find((p) => p.code === "NR2-2")?.water?.temperature).toBe(0);
});

test("跨場差額與分池核實，餘數不會被逕列死亡", async ({ page }) => {
  await page.goto("/transfers");
  await expect(button(page, "簽收與分池")).toHaveCount(0);
  await switchEast(page);
  await button(page, "簽收與分池").first().click();
  const dlg = dialog(page);
  await dlg.locator('[name="received"]').fill("22796");
  await expect(dlg.getByText(/實收少 4 尾/)).toBeVisible();
  await dlg.locator('[name="explanation"]').fill("到場重新估算");
  const dest = dlg.locator(".target-row");
  await expect(dest.first().locator(".choice-trigger")).toHaveAttribute("data-value", "");
  await choose(dest.first().locator(".choice-trigger"), "12A-2");
  await dest.first().locator("input:visible").fill("12000");
  await button(dlg, "確認簽收").click();
  await expect(dlg.getByRole("alert")).toContainText(/已分配/);
  await button(dlg, "再分一池").click();
  await choose(dest.nth(1).locator(".choice-trigger"), "12F-2");
  await button(dlg, "末池填入餘數").click();
  await expect(dest.nth(1).locator("input:visible")).toHaveValue("10796");
  await button(dlg, "確認簽收").click();
  await expect(dlg).toHaveCount(0);
  await expect(page.getByText(/到場重新估算/)).toBeVisible();
  const data = await board(page);
  const s = data.shipments.find((x) => x.explanation === "到場重新估算");
  expect(s).toMatchObject({ sent: 22800, received: 22796 });
  for (const [code, n] of [
    ["12A-2", 12000],
    ["12F-2", 10796],
  ] as const) {
    expect(data.ponds.find((p) => p.code === code)?.holdings).toMatchObject([
      { batchId: s?.batchId, count: n },
    ]);
  }
});

test("回看不提供寫入，查閱池期後可下載 CSV 與 JSON", async ({ page }) => {
  await page.goto("/history");
  await expect(page.locator("[data-pond-code]")).toHaveCount(72);
  await expect(button(page, "新增紀錄")).toHaveCount(0);
  await button(page, "前一天").click();
  await expect(page.getByText("8 天前")).toBeVisible();
  await button(page, "查看當時池期的完整報表").click();
  await expect(heading(page, "養殖趨勢")).toBeVisible();
  await pickDate(
    page.getByLabel("報表月份"),
    new Date(Date.now() + 28800000).toISOString().slice(0, 7),
  );
  for (const name of ["下載 CSV", "JSON"]) {
    await button(page, "匯出").click();
    const pending = page.waitForEvent("download");
    await button(page, name).click();
    const file = await pending;
    expect(file.suggestedFilename()).toContain("示範_");
    const text = await readFile(await file.path(), "utf8");
    expect(text).toContain("NR2-3");
    if (name === "JSON") expect(JSON.parse(text)).toMatchObject({ site: "annan", demo: true });
    else expect(text).toContain("均重");
  }
});

test("小螢幕池況、巢狀輸入視窗和功能選單", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/ponds");
  await page
    .locator(".desk-ponds")
    .getByRole("button", { name: /^NR2-3 / })
    .click();
  await expect(heading(page, "NR2-3 池況")).toBeVisible();
  await button(dialog(page), "測水質").click();
  await expect(dialog(page).locator('[name="temperature"]')).toBeVisible();
  await dialog(page).locator('[name="temperature"]').fill("26.2");
  await page.keyboard.press("Escape");
  await expect(heading(page, "NR2-3 池況")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await visit(page, "/reports");
  await expect(heading(page, "養殖趨勢")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390);
  await checkA11y(page);
});

test("池位標籤只含場別池號，別名解析與失效池號", async ({ page }) => {
  await page.goto("/p/hualien/E1");
  await expect(heading(page, "12E-1")).toBeVisible();
  await button(page, "池位連結與 QR Code").click();
  const dlg = dialog(page);
  await expect(dlg.getByLabel("池位連結")).toHaveValue(/\/p\/hualien\/12E-1$/);
  const download = page.waitForEvent("download");
  await button(dlg, "下載標籤").click();
  const svg = await readFile(await (await download).path(), "utf8");
  expect(svg).toContain("12E-1");
  expect(svg).toContain("<path");
  await page.goto("/p/annan/D1");
  await expect(heading(page, "D1")).toBeVisible();
  await page.goto("/p/annan/SP3");
  await expect(heading(page, "無法識別池位")).toBeVisible();
});

// Route interception in WebKit can miss requests made after the application
// worker claims the page. Only the simulated gateway needs full interception.
const gateway = test.extend({ serviceWorkers: "block" });
gateway("登出或授權失效後隔離草稿及已快取的查詢", async ({ page }) => {
  // Simulate a gateway. The Go suite separately exercises the real credential store.
  const allowed = new Set(["one", "two"]);
  let n = 0;
  await page.route("**/api/v1/**", async (route) => {
    const r = route.request();
    const key = r.headers().authorization?.replace(/^Bearer /, "") ?? "";
    if (!allowed.has(key))
      return route.fulfill({ status: 401, contentType: "text/plain", body: "請先登入" });
    if (r.url().endsWith("/session"))
      return route.fulfill({ json: { name: key, role: "operator", demo: false } });
    if (r.url().endsWith("/board")) n++;
    return route.continue();
  });
  await page.goto("/ponds");
  async function login(key: string) {
    await page.getByLabel("存取金鑰").fill(key);
    await button(page, "登入").click();
  }
  await login("invalid");
  await expect(page.getByRole("alert")).toHaveText("金鑰無效或已停用");
  await login("one");
  await button(page, "測水質").click();
  await dialog(page).locator('[name="ph"]').fill("7.82");
  await close(page);
  await page.getByRole("button", { name: /帳號與資料來源/ }).click();
  await button(dialog(page), "登出").click();
  await login("two");
  await button(page, "測水質").click();
  await expect(dialog(page).locator('[name="ph"]')).toHaveValue("");
  expect(n).toBe(2);
  await close(page);
  await page.context().setOffline(true);
  await expect(page.locator(".offline")).toBeVisible();
  allowed.delete("two");
  const expired = page.waitForResponse(
    (response) => response.url().endsWith("/api/v1/changes") && response.status() === 401,
  );
  await page.context().setOffline(false);
  await expired;
  await expect(heading(page, "登入草蝦場務")).toBeVisible();
  await login("one");
  await expect(heading(page, "NR2-3")).toBeVisible();
  expect(n).toBe(3);
});

test("眼標個體到 N5 分缸，串起子代與親本", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/breeding");
  const dlg = dialog(page);
  const field = (label: string) =>
    dlg
      .locator("label")
      .filter({ hasText: label })
      .locator("input:not([hidden]),.choice-trigger,.date-trigger,textarea")
      .first();
  const action = (name: string) => button(page, name).click();
  const submit = async (name = "確認登記") => {
    await button(dlg, name).click();
    await expect(dlg).toHaveCount(0);
  };
  await action("上眼標");
  await field("來源缸").click();
  await page.locator('.picker-surface [role=option][data-value^="MT1-2/"]').first().click();
  await dlg.getByRole("button", { name: "母蝦", exact: true }).click();
  await dlg.getByPlaceholder("輸入眼標編號").fill("demo-lab-01");
  await field("個體體重").fill("42.1");
  await close(page, "稍後繼續");
  await visit(page, "/records");
  await expect(page.locator(".log-row").first()).toBeVisible();
  await visit(page, "/breeding");
  await action("草稿 1");
  await page.getByRole("button", { name: /繼續填寫/ }).click();
  await expect(field("個體體重")).toHaveValue("42.1");
  await submit();
  await page.getByPlaceholder("搜尋眼標、缸號或家系").fill("DEMO-LAB-01");
  await action("移缸");
  await choose(field("目的缸"), "M2");
  await submit();
  await action("登記觀測");
  await action("階段 0.5");
  await expect(button(dlg, "階段 0.5")).toHaveAttribute("aria-pressed", "true");
  await action("未測");
  await field("階段未測原因").fill("未觀測");
  await action("階段 0");
  await expect(button(dlg, "階段 0")).toHaveAttribute("aria-pressed", "true");
  await expect(field("階段未測原因")).toHaveCount(0);
  await field("個體體重").fill("59.4");
  await submit();
  for (const attempt of [1, 2]) {
    await action("移出待產");
    await choose(field("產卵桶"), "SP5");
    await submit();
    if (attempt === 1) {
      await action("未產回缸");
      await submit("未產回缸");
    }
  }
  await action("登記產卵");
  await field("卵數").fill("560");
  await field("受精率").fill("92.4");
  await choose(field("交配方式"), { label: "自然交配" });
  await submit();
  await action("回原缸");
  await submit();
  await action("確認孵化");
  await field("N2 估計尾數").fill("480");
  await expect(field("N2 暫置位置")).toHaveCount(0);
  await dlg.getByRole("button", { name: /暫置、備缸與交班/ }).click();
  await field("N2 暫置位置").fill("測試暫置桶");
  await submit();
  await action("分配育苗缸");
  await field("子代家系").fill("分缸測試");
  await field("子代代數").fill("F1");
  await field("N5 總尾數").fill("400");
  await choose(field("育苗缸 1"), "LR1");
  await field("分配尾數 1").fill("230");
  await button(dlg, "增加育苗缸").click();
  await choose(field("育苗缸 2"), "LR2");
  await field("分配尾數 2").fill("180");
  await button(dlg, "確認登記").click();
  await expect(dlg.getByRole("alert")).toContainText("分配尾數合計");
  await field("分配尾數 2").fill("170");
  await submit();
  await expect(page.locator(".brood-history")).toContainText("分苗至 2 缸");
  await expect(page.locator(".brood-history")).toContainText("未產回原缸");
  const data = await board(page);
  const batch = data.batches.find((x) => x.family === "分缸測試");
  expect(batch).toMatchObject({ generation: "F1", mother: "DEMO-LAB-01", n5: 400 });
  expect(
    data.ponds.find((p) => p.code === "LR1")?.holdings.find((h) => h.batchId === batch?.id)?.count,
  ).toBe(230);
  expect(
    data.ponds.find((p) => p.code === "LR2")?.holdings.find((h) => h.batchId === batch?.id)?.count,
  ).toBe(170);
});

test("間捕不得提前清池，同日清池再開保留兩期", async ({ page }) => {
  test.setTimeout(50_000);
  // Use consecutive minutes inside the same day, even across the Taipei
  // midnight boundary. Reviewing a draft must not move its timestamp.
  const began = Math.floor((Date.now() - 120_000) / 300_000) * 300_000;
  await page.clock.setFixedTime(new Date(began));
  await page.goto("/p/annan/NR1-4");
  await expect(heading(page, "NR1-4")).toBeVisible();
  await visit(page, "/ponds");
  await expect(heading(page, "NR1-4")).toBeVisible();
  const dlg = dialog(page);
  const set = (name: string, value: string) => dlg.locator('[name="' + name + '"]').fill(value);
  async function save() {
    await button(dlg, "儲存紀錄").click();
    await expect(dlg).toHaveCount(0);
  }
  async function stock(name: string) {
    await button(page, "登記放養").click();
    await set("name", name);
    await set("count", "150");
    await save();
  }
  async function harvest(n: string) {
    await button(page, "新增紀錄").click();
    await button(dlg, "間捕與收成").click();
    await set("count", n);
    await set("meanWeightG", "15.78");
    await set("destination", "合成資料");
    await save();
  }
  async function prepareClosure() {
    await button(page, "新增紀錄").click();
    await dlg.getByRole("button", { name: /池況與清池/ }).click();
    await choose(dlg.locator('.choice-trigger[data-name="action"]'), "close");
    await set("explain", "測試封存");
    await dlg.getByRole("checkbox").check();
  }
  await stock("測試同日開養甲");
  await harvest("20");
  await prepareClosure();
  await button(dlg, "儲存紀錄").click();
  await expect(dlg.getByRole("alert")).toBeVisible();
  await close(page);
  await page.clock.setFixedTime(new Date(began + 60_000));
  await harvest("130");
  await prepareClosure();
  // The previous closure form was filled while twenty had been removed.
  // A fresh review is required after entering the remaining harvest.
  const time = dlg.locator(".time-trigger");
  const before = (await time.getAttribute("data-value"))!;
  await button(dlg, "已核對，使用最新版本").click();
  await expect(time).toHaveAttribute("data-value", before);
  await expect(time).toHaveAttribute("data-invalid", "true");
  await expect(dlg.getByRole("status")).toContainText("本池最近作業");
  await button(dlg, "儲存紀錄").click();
  await expect(dlg).toBeVisible();
  await button(dlg, "使用現在時間").click();
  await expect(time).not.toHaveAttribute("data-value", before);
  await expect(dlg.getByRole("checkbox")).not.toBeChecked();
  await dlg.getByRole("checkbox").check();
  await save();
  await stock("測試同日開養乙");
  await button(page, "池期報表").click();
  await page.getByLabel("養殖期").click();
  await expect(page.getByRole("option").filter({ hasText: "已封存" })).toHaveCount(1);
  await page.keyboard.press("Escape");
  const date = new Date(began + 28800000).toISOString().slice(0, 7);
  const report = await page.request.get("/api/v1/month/annan?month=" + date);
  expect(report.ok()).toBeTruthy();
  const month: import("../apps/dashboard/src/api/types").MonthReport = await report.json();
  const periods = month.rows.filter((r) => r.pond === "NR1-4");
  expect(periods).toHaveLength(2);
  expect(periods.find((r) => r.status === "closed")).toMatchObject({
    harvested: 150,
    closingCount: 0,
  });
  expect(periods.find((r) => r.status === "active")).toMatchObject({
    stocked: 150,
    closingCount: 150,
  });
  await button(page, "全場月結").click();
  await expect(page.getByRole("heading", { name: "全場月結" })).toBeVisible();
});

test("從作業紀錄篩選後，新增會沿用指定的場別與池位", async ({ page }) => {
  await page.goto("/records");
  await switchEast(page);
  await button(page, "篩選").click();
  await choose(page.getByRole("combobox", { name: "池缸", exact: true }), "12A-1");
  await button(page, "套用篩選").click();
  await button(page, "新增紀錄").click();
  await expect(dialog(page).getByLabel("登記池缸")).toHaveAttribute("data-value", "12A-1");
  await expect(dialog(page)).toContainText("花蓮場");
});

async function checkExcel(page: Page, sheets: string[]) {
  const downloading = page.waitForEvent("download");
  await button(page, "Excel").click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^示範_.*\.xlsx$/);
  const files = unzipSync(await readFile(await download.path()));
  const manifest = strFromU8(files["xl/workbook.xml"]!);
  for (const name of sheets) expect(manifest).toContain('name="' + name + '"');
  expect(strFromU8(files["xl/worksheets/sheet1.xml"]!)).toContain("示範資料");
  await download.delete();
}

test("池期與全場月結提供可讀的分頁 Excel，保留示範註記", async ({ page }) => {
  await page.goto("/reports");
  await expect(heading(page, "養殖趨勢")).toBeVisible();
  await button(page, "匯出").click();
  await checkExcel(page, ["池期摘要", "抽樣秤重", "每日投料", "水質紀錄"]);
  await button(page, "全場月結").click();
  await expect(heading(page, "全場月結")).toBeVisible();
  await button(page, "匯出").click();
  await checkExcel(page, ["全場月結"]);
});

test("跨班接續備餌、登記入庫與領用，不能超領或自動算進池位實投", async ({ page }) => {
  const before = await board(page);
  await page.goto("/logbook");
  await expect(page.locator("button.work-row").first()).toBeVisible();
  await checkA11y(page);
  await button(page, "新增場務").click();
  const dlg = dialog(page);
  const title = "夜間交班 E2E";
  const row = page.locator("button.work-row").filter({ hasText: title });
  await choose(dlg.getByRole("combobox", { name: "類別" }), "preparation");
  await dlg.getByLabel("主旨").fill(title);
  await dlg.getByLabel("備餌批號").fill("L-E2E-" + Date.now());
  await dlg.getByLabel("工作內容").fill("次班核對數量");
  await close(page, "保留草稿");
  await visit(page, "/dashboard");
  await visit(page, "/logbook");
  await button(page, "接續草稿").click();
  await expect(dlg.getByLabel("主旨")).toHaveValue(title);
  await close(page, "登記場務");
  await expect(row).toContainText("餘 0 份");
  const action = dlg.getByRole("combobox", { name: "接續作業" });
  const qty = dlg.getByRole("spinbutton", { name: /數量/ });
  const detail = dlg.getByLabel("回覆或核對結果");
  await row.click();
  await choose(action, "store");
  await qty.fill("12");
  await detail.fill("次日核對在庫");
  await checkA11y(page);
  await close(page, "儲存回覆");
  await expect(row).toContainText("餘 12 份");
  await row.click();
  await choose(action, "issue");
  await qty.fill("13");
  await choose(dlg.getByLabel("領用去向"), { label: "LR1" });
  await detail.fill("向 LR1 交付成品");
  await button(dlg, "儲存回覆").click();
  await expect(qty).toBeVisible();
  expect(await qty.evaluate((el) => (el as HTMLInputElement).validity.rangeOverflow)).toBe(true);
  await qty.fill("12");
  await close(page, "儲存回覆");
  await expect(row).toContainText("餘 0 份");
  await row.click();
  await choose(action, "close");
  await detail.fill("餘數已盤點");
  await close(page, "儲存回覆");
  await expect(row).toContainText("已結案");
  await row.click();
  await expect(action).toHaveAttribute("data-value", "reopen");
  await detail.fill("補資料");
  await close(page, "儲存回覆");
  await expect(row).toContainText("待處理");
  await checkExcel(page, ["工作單", "交班與出入庫歷程", "藻房月計", "藻房原始登記"]);
  expect((await board(page)).revision).toBe(before.revision);
});
test.describe("手機場務", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("手機新增真正的零值，作廢後保留原單並撤回月計", async ({ page }) => {
    await page.goto("/logbook");
    await page.getByText("藻房月計", { exact: true }).click();
    const summary = page.locator(".output-stats");
    await expect(summary).toBeVisible();
    const previous = await summary.locator("dd").allTextContents();
    await button(page, "新增場務").tap();
    const dlg = dialog(page);
    const title = "手機藻房 E2E";
    await dlg.getByLabel("主旨").fill(title);
    await dlg.getByLabel("Tube").fill("0");
    await dlg.getByLabel("取用量 L").fill("1.25");
    await dlg.getByLabel("工作內容").fill("未量項目留白");
    await close(page, "登記場務");
    const row = page.locator("button.work-row").filter({ hasText: title });
    await expect(row).toContainText("已結案");
    await expect(summary.locator("dd").last()).toHaveText(String(Number(previous.at(-1)) + 1.25));
    await row.tap();
    await expect(dlg).toContainText("Tube 0");
    await choose(dlg.getByRole("combobox", { name: "接續作業" }), "void");
    await dlg.getByLabel("回覆或核對結果").fill("重複登記");
    await close(page, "儲存回覆");
    await expect(row).toContainText("已作廢");
    await expect(summary.locator("dd")).toHaveText(previous);
    await row.tap();
    await expect(button(dlg, "儲存回覆")).toHaveCount(0);
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBeTruthy();
    await close(page, "關閉紀錄");
  });
});
