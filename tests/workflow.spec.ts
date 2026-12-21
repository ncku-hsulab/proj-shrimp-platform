import type { Board } from "../apps/dashboard/src/api/types";
import { choose, pickDate } from "./controls";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { switchEast, enter, visit } from "./location";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const btn = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const tasks = (p: Page) => p.locator("#station-tasks");
const ponds = (p: Page) => p.locator(".assignment-list");

test("全域切場沿用各場步驟，禁止花蓮進入其他階段和專屬紙單", async ({ page }) => {
  await page.goto("/");
  await enter(page, "work");
  const route = page.getByRole("group", { name: "標準養殖流程" });
  await expect(route.getByRole("button")).toHaveCount(6);
  await expect(page.getByRole("navigation", { name: "作業捷徑" }).getByRole("link")).toHaveCount(4);
  await expect(page.getByRole("link", { name: /紙單/ })).toHaveCount(0);
  await btn(page, "移出").tap();
  await tasks(page).getByRole("link", { name: "跨場送出" }).tap();
  await ponds(page).getByRole("button", { name: /^LR1 / }).tap();
  const send = page.getByRole("dialog", { name: "跨場送出" });
  await expect(send).toContainText("送往花蓮場");
  await expect(send.locator("[name=reason]")).toHaveCount(0);
  await send.getByRole("button", { name: "取消" }).tap();
  await expect(send).toHaveCount(0);
  await switchEast(page);
  await expect(page).toHaveURL("/work");
  await expect(route.locator("button:disabled")).toHaveCount(5);
  await expect(route.getByRole("button", { name: "育成" })).toBeEnabled();
  await expect(page.getByRole("link", { name: "眼標名冊" })).toHaveCount(0);
  await btn(page, "育成").tap();
  await btn(page, "接苗開池").tap();
  await expect(tasks(page)).toContainText("開池放養");
  await enter(page, "work");
  await btn(page, "移出").tap();
  await expect(tasks(page)).toContainText("跨場送出");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await switchEast(page);
  await btn(page, "育成").tap();
  await expect(tasks(page)).toContainText("接苗簽收");
  for (const href of [
    "/breeding",
    "/tasks/finish/checklist?paper=scan",
    "/tasks/field/weigh?paper=issue",
    "/tasks/nursery/check",
  ]) {
    await page.goto(href);
    await expect(page.getByRole("heading", { name: "作業流程" })).toBeVisible();
    await expect(page.locator(".site-caption")).toHaveText("花蓮場");
  }
  await enter(page, "browse", "花蓮場");
  const tabs = page.getByRole("navigation", { name: "總覽導覽" });
  await expect(tabs.getByRole("link")).toHaveCount(5);
  await tabs.getByRole("link", { name: "育成分析" }).tap();
  await expect(page.getByRole("heading", { name: "育成分析" })).toBeVisible();
  await btn(page, "進貨試算").tap();
  await expect(page.getByText("12E-1", { exact: true }).first()).toBeVisible();
  await enter(page, "work", "花蓮場");
  await expect(page.getByRole("navigation", { name: "作業捷徑" }).getByRole("link")).toHaveCount(4);
  await expect(route.locator("button:enabled")).toHaveCount(1);
});

test("花蓮逐池日總量區分已填、空白，紙單沿用選定日期與任務範圍", async ({ page }) => {
  await page.goto("/");
  await switchEast(page);
  await btn(page, "育成").tap();
  await tasks(page).getByRole("link", { name: "投料量登記" }).tap();
  // In the first hours after midnight today's fixture meal may still belong
  // to yesterday. Pick the actual sample day, including across month ends.
  const board: Board = await (await page.request.get("/api/v1/board")).json();
  const sampleDay = board.ponds
    .find((p) => p.site === "hualien" && p.code === "12B-1")!
    .sampleAt!.slice(0, 10);
  if (sampleDay !== board.now.slice(0, 10)) await pickDate(page.getByLabel("作業日期"), sampleDay);
  const filled = ponds(page).getByRole("button", { name: /^12E-1 / });
  await expect(filled).toBeEnabled();
  await filled.tap();
  const viewer = page.getByRole("dialog");
  await expect(viewer).toContainText("每日總量");
  await expect(viewer.getByRole("button", { name: "更正紀錄" })).toBeVisible();
  await viewer.getByRole("button", { name: "完成" }).tap();
  await expect(viewer).toHaveCount(0);
  await ponds(page)
    .getByRole("button", { name: /^12B-1 / })
    .tap();
  const editor = page.getByRole("dialog");
  await expect(editor.locator(".feed-selected")).toHaveText(/育成/);
  await expect(editor).toContainText("秤重料號");
  await editor.getByRole("button", { name: "取消" }).tap();
  await expect(editor).toHaveCount(0);
  const date = page.getByLabel("作業日期");
  const prior = await date.evaluate((e: HTMLElement) =>
    new Date(Date.parse(e.dataset.value!) - 86400000).toISOString().slice(0, 10),
  );
  await pickDate(date, prior);
  await page.getByRole("link", { name: /列印投料量登記/ }).tap();
  await expect(page.getByRole("heading", { name: "投餵紀錄紙單" })).toBeVisible();
  await expect(page.getByLabel("作業日期")).toHaveAttribute("data-value", prior);
  await expect(page.getByRole("radio")).toHaveCount(0);
  await btn(page, "掃描回填").tap();
  await expect(page).toHaveURL(/paper=scan/);
  await page.reload();
  await expect(btn(page, "掃描回填")).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("link", { name: "投料量登記" }).tap();
  await expect(ponds(page)).toBeVisible();
  await page.goto("/tasks/grow/sample");
  await expect(page.getByRole("heading", { name: "生長紀錄" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "紙本輸入" })).toHaveCount(0);
});

test("月記從時間軸寫入、整月彙整、顯示原單更正入口，跨場隔離", async ({ page }) => {
  await page.goto("/journal");
  await switchEast(page);
  await choose(page.getByLabel("記事池位"), "12E-1");
  await btn(page, "記事").tap();
  await btn(page, "撰寫池月記").tap();
  const editor = page.getByRole("dialog");
  await expect(editor.locator(".choice-trigger[data-name=kind]")).toHaveAttribute(
    "data-value",
    "monthly",
  );
  await editor.locator("textarea[name=text]").fill("本月案例：東池完成複測");
  await editor.locator("input[name=response]").fill("已交接");
  await btn(page, "儲存紀錄").tap();
  await expect(editor).toHaveCount(0);
  await expect(page.locator(".journal-day").filter({ hasText: "東池完成複測" })).toHaveCount(1);
  await btn(page, "整月彙整").tap();
  await expect(page.getByRole("heading", { name: "池月記" })).toBeVisible();
  await expect(page.getByText(/東池完成複測/).last()).toContainText("已交接");
  await btn(page, "記事").tap();
  await btn(page, "更正本月池月記").tap();
  await expect(editor.locator("textarea[name=text]")).toHaveValue("本月案例：東池完成複測");
  await editor.locator("textarea[name=text]").fill("東池複測結果已確認");
  await editor.getByLabel("更正原因").fill("核對原稿");
  await btn(page, "儲存更正").tap();
  await expect(editor).toHaveCount(0);
  await expect(page.getByText(/東池複測結果已確認/)).toHaveCount(1);
  await expect(page.getByText(/東池完成複測/)).toHaveCount(0);
  await visit(page, "/journal", "安南試驗場");
  await expect(page.getByLabel("記事池位")).toHaveAttribute("data-value", "");
  await expect(page.getByText(/東池複測結果已確認/)).toHaveCount(0);
  await switchEast(page);
  await expect(page.getByLabel("記事池位")).toHaveAttribute("data-value", "12E-1");
  await expect(page.getByText(/東池複測結果已確認/)).toHaveCount(1);
  await page.getByRole("link", { name: /查看月結/ }).tap();
  await expect(page).toHaveURL(/\/month$/);
  await expect(page.locator(".site-caption")).toHaveText("花蓮場");
});

test("清池前未結清的存量直接導向正確作業，間捕不自動封存", async ({ page }) => {
  await page.goto("/tasks/grow/close");
  await switchEast(page);
  await expect(page.getByRole("heading", { name: /待結清/ })).toBeVisible();
  await ponds(page)
    .getByRole("button", { name: /^12E-1 / })
    .tap();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("結清在池數量後即可封存");
  await expect(sheet).not.toContainText("儲存紀錄");
  await btn(page, "間捕與收成").tap();
  await expect(page.getByRole("dialog", { name: "間捕與收成" })).toContainText("12E-1");
  await expect(page.locator("input[name=count]")).toBeVisible();
});

test("工作頁在窄螢幕沒有水平捲動，文字及控制元件可辨識", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  for (const href of [
    "/",
    "/sites/annan",
    "/work",
    "/stages/grow",
    "/families",
    "/tasks/grow/feed",
    "/materials",
    "/journal",
    "/analysis",
    "/tasks/finish/checklist?paper=issue",
  ]) {
    await page.goto(href);
    await expect(page.locator("main h1").first()).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
      .toBe(0);
    const scan = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect
      .soft(scan.violations.map((v) => [href, v.id, v.nodes.slice(0, 3).map((n) => n.target)]))
      .toEqual([]);
  }
});

test("待產頁先列各步驟，點選即開啟該母蝦的下一個作業", async ({ page }) => {
  await page.goto("/tasks/spawn/spawn");
  const board = page.getByRole("region", { name: "產卵進度" });
  await expect(board.getByRole("heading")).toHaveCount(4);
  const task = board.locator(".spawn-task").filter({ hasText: "T-031" });
  await task.getByRole("button", { name: "確認孵化" }).click();
  const dialog = page.getByRole("dialog", { name: "確認孵化" });
  await expect(dialog).toContainText("T-031");
  await dialog.getByRole("button", { name: "取消" }).click();
  await board.locator(".spawn-task").filter({ hasText: "T-042" }).locator("button").first().click();
  await expect(page.locator(".brood-main")).toContainText("T-042");
});
