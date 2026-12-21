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
    const name = el.getAttribute("data-hint") ?? el.getAttribute("data-label");
    return (
      !!name &&
      style.opacity === "1" &&
      style.visibility === "visible" &&
      style.content.includes(name)
    );
  });

type DesktopLayout = "page" | "list" | "canvas";
async function desktopRail(page: Page, layout: DesktopLayout, expanded = false) {
  const rail = page.locator(".rail");
  await expect(page.locator(".masthead")).toHaveAttribute("data-layout", layout);
  await expect(page.locator(".masthead[data-expanded]")).toHaveCount(expanded ? 1 : 0);
  const toggle = button(page, expanded ? "收合側欄" : "展開側欄");
  await expect(toggle).toHaveAttribute("aria-expanded", String(expanded));
  await expect(toggle).toHaveAttribute("aria-controls", "desktop-menu");
  await expect(rail.locator("#desktop-menu")).toBeVisible();
  await expect(rail).toBeInViewport({ ratio: 1 });
  // Check the actual occupied space. The transparent pointer pass-through
  // containing the rail is wider than the collapsed controls inside it.
  const geometry = () =>
    rail.evaluate((el) => {
      const box = (sel: string) => el.querySelector(sel)!.getBoundingClientRect();
      const rect = el.getBoundingClientRect();
      const controls = box(".rail-top"),
        tabs = box(".bar-tabs"),
        dock = box(".header-tools");
      const active = box(":is(.bar-tabs, .bar-dropdown) > .nav-link.active"),
        mark = box(".bar-tabs > .nav-current");
      const edge = document.querySelector("main")!.getBoundingClientRect().left;
      const gap = Math.min(rect.top, innerHeight - rect.bottom);
      return {
        position:
          rect.x >= 8 && gap > 0 && Math.abs(rect.top + rect.height / 2 - innerHeight / 2) < 1
            ? "floating"
            : Math.abs(rect.x) < 1 &&
                Math.abs(rect.y) < 1 &&
                Math.abs(rect.height - innerHeight) < 1
              ? "full"
              : "moving",
        size: rect.width < 90 ? "narrow" : rect.width >= 160 ? "wide" : "moving",
        separated:
          controls.top >= rect.top &&
          controls.bottom <= tabs.top + 0.5 &&
          tabs.bottom <= dock.top + 0.5 &&
          dock.bottom <= rect.bottom + 1,
        tracked:
          Math.max(
            Math.abs(active.left - mark.left),
            Math.abs(active.top - mark.top),
            Math.abs(active.width - mark.width),
            Math.abs(active.height - mark.height),
          ) < 1,
        reserved: edge >= rect.right - 1 ? "document" : Math.abs(edge) < 1 ? "canvas" : "overlap",
      };
    });
  await expect.poll(geometry).toEqual({
    position: expanded || layout !== "canvas" ? "full" : "floating",
    size: expanded ? "wide" : "narrow",
    separated: true,
    tracked: true,
    reserved: layout === "canvas" ? "canvas" : "document",
  });
  const label = rail.locator(":is(.bar-tabs, .bar-dropdown) > .nav-link.active .nav-text");
  await expect(label).toHaveCSS("opacity", expanded ? "1" : "0");
}

test("首頁選場、再選入口。作業與分析各自導覽，滑鼠與鍵盤都能辨識快捷工具", async ({ page }) => {
  await page.goto("/");
  const workspace = page.locator(".rail,.bar-tabs,.tab-bar,.header-tools,.site-switch");
  await expect(page.getByRole("navigation", { name: "選擇場域" }).getByRole("link")).toHaveCount(2);
  await expect(workspace).toHaveCount(0);
  await link(page, "花蓮場").click();
  await expect(page.getByRole("navigation", { name: "選擇入口" }).getByRole("link")).toHaveCount(2);
  await expect(workspace).toHaveCount(0);
  await link(page, "作業流程").click();
  const dock = page.getByRole("navigation", { name: "快捷工具" });
  const work = page.getByRole("navigation", { name: "作業導覽" });
  await expect(work).toBeVisible();
  await expect(work).not.toContainText(/分析|報表|花蓮|安南/);
  await expect(dock.getByRole("button")).toHaveCount(2);
  await expect(dock.getByRole("link")).toHaveCount(1);
  await expect(
    page.locator(".masthead .lucide-plus,.masthead .page-create,.masthead .appearance"),
  ).toHaveCount(0);
  for (const [width, height] of [
    [1440, 900],
    [1024, 600],
    [961, 540],
  ]) {
    await page.setViewportSize({ width, height });
    await noOverflow(page);
    await desktopRail(page, "page");
  }
  const search = dock.getByRole("button", { name: "搜尋池號或批次" });
  const account = dock.getByRole("button", { name: /帳號與資料來源/ });
  const back = link(page, "回首頁");
  await account.hover();
  await expect.poll(() => hint(account)).toBe(true);
  await account.click();
  await page.getByRole("dialog").getByRole("button", { name: "亮色" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await button(page, "完成").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.mouse.move(600, 235);
  await search.focus();
  await page.keyboard.press("Tab");
  await expect(back).toBeFocused();
  await expect.poll(() => hint(back)).toBe(true);
  const basic = button(page, "基本資料");
  await basic.focus();
  await expect.poll(() => hint(basic)).toBe(true);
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
  await desktopRail(page, "canvas");
  await button(page, "收合池況").click();
  await button(page, "展開池況").click();
  await expect(page.locator(".inspector-id")).toContainText("12E-1");
  await back.click();
  await expect(page).toHaveURL("/");
  await expect(dock).toHaveCount(0);
});

test("列表保留新增操作，從側欄切換場域會更新基本資料選項並留在原頁", async ({ page }) => {
  await page.goto("/records");
  await expect(page.locator(".log-row").first()).toBeVisible();
  await expect(page.locator("main .page-create")).toHaveAccessibleName("新增紀錄");
  await expect(page.locator(".rail .lucide-plus")).toHaveCount(0);
  const site = page.getByRole("combobox", { name: "切換場域" });
  const basic = button(page, "基本資料");
  await expect(site).toHaveAttribute("data-value", "annan");
  await basic.press("ArrowRight");
  await expect(link(page, "餌料與添加劑")).toBeFocused();
  await expect(link(page, "種蝦與繁殖")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(basic).toBeFocused();
  await site.click();
  const menu = page.getByRole("listbox", { name: "切換場域" });
  await expect(menu.getByRole("option")).toHaveCount(2);
  await expect(menu.getByRole("option", { selected: true })).toHaveAccessibleName("安南試驗場");
  await page.keyboard.press("Escape");
  await expect(site).toBeFocused();
  await expect(site).toHaveAttribute("data-value", "annan");
  await site.press("ArrowDown");
  await expect(menu).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expect(site).toHaveAttribute("data-value", "hualien");
  await expect(page.locator(".site-caption")).toHaveText("花蓮場");
  await expect(page).toHaveURL("/records");
  await expect(page.locator(".log-row").first()).toBeVisible();
  await basic.click();
  await expect(link(page, "家系與批次")).toBeVisible();
  await expect(link(page, "種蝦與繁殖")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(basic).toBeFocused();
  await page.keyboard.press("/");
  await expect(page.getByRole("dialog").getByRole("searchbox")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // A common page stays open on site change. An Annan-only task must return
  // to the Hualien workflow instead of retaining unavailable controls.
  await site.click();
  await menu.getByRole("option", { name: "安南試驗場" }).click();
  await expect(site).toHaveAttribute("data-value", "annan");
  await visit(page, "/breeding");
  await site.click();
  await menu.getByRole("option", { name: "花蓮場" }).click();
  await expect(page).toHaveURL("/work");
  const stages = page.getByRole("group", { name: "標準養殖流程" });
  await expect(stages.locator("button:enabled")).toHaveCount(1);
  await expect(stages.getByRole("button", { name: "育成" })).toBeEnabled();
  await expect(site).toHaveAttribute("data-value", "hualien");
});

test("場圖為浮動膠囊，其餘頁面貼左，展開後收合能回復原位", async ({ page }) => {
  await page.setViewportSize({ width: 1352, height: 657 });
  for (const [path, layout] of [
    ["/journal", "page"],
    ["/records", "list"],
    ["/dashboard", "canvas"],
  ] as const) {
    await page.goto(path);
    await desktopRail(page, layout);
    const active = page.locator(".bar-tabs > .active");
    const before = await active.getAttribute("href");
    await active.hover();
    await expect.poll(() => hint(active)).toBe(true);
    await button(page, "展開側欄").click();
    await desktopRail(page, layout, true);
    await expect(active).toHaveAttribute("href", before!);
    await expect(page.locator(".site-switch .site-name")).toHaveCSS("opacity", "1");
    await button(page, "收合側欄").click();
    await desktopRail(page, layout);
    await expect(active).toHaveAttribute("href", before!);
  }
});

test("只有手動切換會展開和收合側欄，跨頁與來回查看兩份報表都不改變偏好", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 961, height: 460 });
  await page.goto("/records");
  await desktopRail(page, "list");
  const toggle = button(page, "展開側欄");
  await toggle.focus();
  await expect.poll(() => hint(toggle)).toBe(true);
  await toggle.press("Enter");
  await desktopRail(page, "list", true);
  await visit(page, "/journal");
  await desktopRail(page, "page", true);
  await visit(page, "/materials");
  await desktopRail(page, "list", true);
  await visit(page, "/dashboard");
  await desktopRail(page, "canvas", true);
  // Both side panes remain open at the narrowest desktop width. The map mode
  // switch must leave the entire filter target available, including its icon.
  await expect
    .poll(() =>
      page.locator(".field-head").evaluate((el) => {
        const mode = el.querySelector(".segments")!.getBoundingClientRect();
        const filter = el.querySelector(".brief-scope")!.getBoundingClientRect();
        return filter.left - mode.right;
      }),
    )
    .toBeGreaterThan(0);
  await visit(page, "/month");
  await desktopRail(page, "list", true);
  await visit(page, "/reports");
  await desktopRail(page, "page", true);
  await visit(page, "/month");
  await desktopRail(page, "list", true);
  await button(page, "收合側欄").press("Space");
  await desktopRail(page, "list");
  await visit(page, "/reports");
  await desktopRail(page, "page");
  await visit(page, "/month");
  await desktopRail(page, "list");
  await visit(page, "/dashboard");
  await desktopRail(page, "canvas");
  await visit(page, "/records");
  await desktopRail(page, "list");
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
      const last = page.locator("#station-tasks").getByRole("link").last();
      await expect(last).toBeInViewport({ ratio: 0.99 });
      await expect(
        page
          .locator(width <= 960 ? ".app-bar" : "#station-tasks")
          .getByRole("heading", { name: stage }),
      ).toBeVisible();
      await noOverflow(page);
      if (width <= 960) await link(page, "作業流程").last().click();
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
    await expect.poll(taken).toContain("workflow-restore");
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
