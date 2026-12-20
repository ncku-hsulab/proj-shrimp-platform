import { expect, test, type Page, type Locator } from "@playwright/test";
import { enter, visit } from "./location";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const noOverflow = async (page: Page) => {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const root = document.documentElement;
        return Math.max(0, root.scrollHeight - innerHeight, root.scrollWidth - innerWidth);
      }),
    )
    .toBeLessThanOrEqual(1);
};
const hint = (button: Locator) =>
  button.evaluate((el) => {
    const style = getComputedStyle(el, "::after");
    return (
      style.opacity === "1" &&
      style.visibility === "visible" &&
      style.content.includes(el.getAttribute("data-hint")!)
    );
  });
test("首頁選場、再選入口。桌面選單與垂直工具列分工，鍵盤與滑鼠都能辨識快捷操作", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "選擇場域" }).getByRole("link")).toHaveCount(2);
  await expect(page.locator(".tool-dock,.bar-tabs,.tab-bar")).toHaveCount(0);
  await link(page, "花蓮場").click();
  await expect(page.getByRole("navigation", { name: "選擇入口" }).getByRole("link")).toHaveCount(2);
  await expect(page.locator(".tool-dock,.bar-tabs,.tab-bar")).toHaveCount(0);
  await link(page, "作業流程").click();
  const dock = page.getByRole("navigation", { name: "快捷工具" });
  const work = page.getByRole("navigation", { name: "作業導覽" });
  await expect(work).toBeVisible();
  await expect(work).not.toContainText(/分析|報表|花蓮|安南/);
  await expect(dock.getByRole("button")).toHaveCount(3);
  for (const [width, height] of [
    [1440, 900],
    [1024, 600],
    [961, 540],
  ]) {
    await page.setViewportSize({ width, height });
    await noOverflow(page);
    const box = (await dock.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(10);
    expect(box.width).toBeLessThanOrEqual(62);
    expect(box.height).toBeLessThan(height / 2);
    expect(Math.abs(box.y + box.height / 2 - height / 2)).toBeLessThan(1);
    expect(
      await work.evaluate((el) => {
        const b = el.getBoundingClientRect();
        return Math.abs(b.left + b.width / 2 - innerWidth / 2);
      }),
    ).toBeLessThan(1);
  }
  const theme = dock.getByRole("button", { name: "切換亮色" });
  await theme.hover();
  await expect.poll(() => hint(theme)).toBe(true);
  await theme.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.mouse.move(600, 235);
  await page.keyboard.press("Tab");
  const back = link(page, "回首頁");
  await expect(back).toBeFocused();
  await expect.poll(() => hint(back)).toBe(true);
  const basic = button(page, "基本資料");
  await basic.focus();
  await page.keyboard.press("ArrowDown");
  await expect(link(page, "餌料與添加劑")).toBeFocused();
  await expect(link(page, "種蝦與繁殖")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(basic).toBeFocused();
  await visit(page, "/families");
  await expect(basic).toHaveClass(/active/);
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog").getByRole("searchbox")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await enter(page, "browse", "花蓮場");
  await expect(page.getByRole("navigation", { name: "分析導覽" }).getByRole("link")).toHaveCount(5);
  await expect(work).toHaveCount(0);
  await expect(dock.getByRole("button")).toHaveCount(2);
  await expect(page.getByRole("button", { name: /快速新增|新增紀錄|測水質/ })).toHaveCount(0);
  await expect(page.locator(".inspector-id")).toContainText("12E-1");
  await button(page, "收合池況").click();
  await button(page, "展開池況").click();
  await expect(page.locator(".inspector-id")).toContainText("12E-1");
  await back.click();
  await expect(page).toHaveURL("/");
  await expect(dock).toHaveCount(0);
});

test("流程圖、最長任務清單及兩層入口在矮螢幕仍能完整顯示", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [844, 390],
    [1024, 540],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(link(page, "安南試驗場")).toBeVisible();
    await noOverflow(page);
    await link(page, "安南試驗場").click();
    await expect(link(page, "分析瀏覽")).toBeVisible();
    await noOverflow(page);
    await link(page, "作業流程").click();
    for (const stage of ["育成", "肥育"]) {
      await expect(button(page, stage)).toBeInViewport({ ratio: 0.99 });
      await noOverflow(page);
      await button(page, stage).click();
      const last = page.locator("#station-tasks").getByRole("link", { name: "送檢與結果" });
      await expect(last).toBeInViewport({ ratio: 0.99 });
      await expect(
        page.locator("#station-tasks").getByRole("heading", { name: stage }),
      ).toBeVisible();
      await noOverflow(page);
      if (width <= 960) await link(page, "作業流程").click();
    }
  }
});

test.describe("手機導覽", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("節點開展、瀏覽器返回、同層切頁都保留連續轉場", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "此測試觀察 Chromium 的原生轉場動畫事件");
    await page.addInitScript(() => {
      document.addEventListener("animationstart", (event) => {
        if (!event.pseudoElement?.includes("transition") || event.animationName.startsWith("-"))
          return;
        const el = document.documentElement;
        el.dataset.observed = (el.dataset.observed || "") + " " + event.animationName;
      });
    });
    await page.goto("/");
    await enter(page, "work");
    const taken = () => page.locator("html").getAttribute("data-observed");
    await expect.poll(taken).toContain("show-top");
    await button(page, "育成").tap();
    await expect(page).toHaveURL("/stages/grow");
    await expect.poll(async () => ((await taken())?.match(/grow-node/g) ?? []).length).toBe(3);
    await link(page, "水質紀錄").tap();
    await expect(page).toHaveURL("/tasks/grow/water");
    await expect.poll(async () => ((await taken())?.match(/grow-node/g) ?? []).length).toBe(4);
    await page.goBack();
    await expect(page).toHaveURL("/stages/grow");
    await expect.poll(taken).toContain("restore-source");
    await expect(page.locator("#station-tasks [data-carry]")).toHaveText("水質紀錄");
    await visit(page, "/records");
    await visit(page, "/journal");
    await expect.poll(taken).toContain("peer-in");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await page.pageErrors()).toEqual([]);
  });
  test("手指切換育成步驟，旋轉不誤選，選擇後只進入當前步驟的任務", async ({
    page,
    browserName,
  }) => {
    await page.goto("/stages/grow");
    const track = page.locator(".step-track");
    const phase = async (label: string, n: number) => {
      await expect(button(page, label)).toHaveAttribute("aria-pressed", "true");
      await expect
        .poll(() => track.evaluate((el, idx) => Math.abs(el.scrollLeft - idx * el.clientWidth), n))
        .toBeLessThan(2);
    };
    await phase("日常育成", 1);
    for (const [width, height] of [
      [844, 390],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await phase("日常育成", 1);
    }
    if (browserName === "chromium") {
      const c = await page.context().newCDPSession(page);
      const b = (await track.boundingBox())!;
      for (let n = 0; n <= 9; n++) {
        await c.send("Input.dispatchTouchEvent", {
          type: n === 0 ? "touchStart" : n === 9 ? "touchEnd" : "touchMove",
          touchPoints: n === 9 ? [] : [{ x: b.x + b.width * (0.88 - 0.09 * n), y: b.y + 63 }],
        });
      }
      await c.detach();
      await phase("收成清池", 2);
      await expect(link(page, "水質紀錄")).toHaveCount(0);
    }
    await button(page, "接苗開池").tap();
    await phase("接苗開池", 0);
    await button(page, "收成清池").tap();
    await phase("收成清池", 2);
    await link(page, "清池封存").tap();
    await expect(page).toHaveURL("/tasks/grow/close");
    await page.goBack();
    await phase("收成清池", 2);
  });
});
