import { choose, pickDate, setClock } from "./controls";
import { enter, visit } from "./location";
import { expect, test, type Page } from "@playwright/test";

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((e) => e.message)).toEqual([]);
});

test.describe("單手場務", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  async function spread(page: Page, from: number, to: number) {
    const client = await page.context().newCDPSession(page);
    const bounds = await page.locator(".plan-scroll").boundingBox();
    if (!bounds) throw new Error("無場圖");
    const x = Math.round(bounds.x + bounds.width * 0.42),
      y = Math.round(bounds.y + bounds.height * 0.48);
    for (let n = 0; n <= 6; n++) {
      const gap = Math.round(from + ((to - from) * n) / 6);
      await client.send("Input.dispatchTouchEvent", {
        type: n === 0 ? "touchStart" : "touchMove",
        touchPoints: [
          { x: x - gap, y, id: 0 },
          { x: x + gap, y, id: 1 },
        ],
      });
    }
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await client.detach();
    return { x, y };
  }
  test("兩指以落點縮放，切頁記住位置，一步回到全場", async ({ page }) => {
    await page.goto("/dashboard");
    const locator = page.getByLabel("定位區域");
    await choose(locator, { label: "全場" });
    const sheet = page.locator(".plan-size");
    const before = await sheet.boundingBox();
    if (!before) throw new Error("無場圖");
    const center = await spread(page, 40, 120);
    await expect(page.locator(".zone-locator span")).toHaveText("300%");
    const after = await sheet.boundingBox();
    if (!after) throw new Error("無場圖");
    for (const [key, axis] of [
      ["width", "x"],
      ["height", "y"],
    ] as const) {
      expect(after[key] / before[key]).toBeCloseTo(3, 2);
      expect(Math.abs(after[axis] + (center[axis] - before[axis]) * 3 - center[axis])).toBeLessThan(
        2,
      );
    }
    await enter(page, "work");
    await page.getByRole("button", { name: "育成", exact: true }).tap();
    await page.locator("#station-tasks").getByRole("link", { name: "水質紀錄" }).tap();
    await page.getByRole("link", { name: "掃描水質紀錄紙單" }).tap();
    await expect(page.getByRole("navigation", { name: "紙單流程" })).toBeVisible();
    await enter(page, "browse");
    await expect(page.locator(".zone-locator span")).toHaveText("300%");
    await expect
      .poll(async () => Math.abs((await sheet.boundingBox())!.x - after.x))
      .toBeLessThan(2);
    await choose(locator, { label: "全場" });
    await expect(page.locator(".plan-scroll")).not.toHaveAttribute("data-zoomed", "true");
    expect(await page.evaluate(() => window.visualViewport?.scale)).toBe(1);
  });
  test("直橫切換錨定檢疫室，橫向池況與回看不落入導覽列", async ({ page }) => {
    await page.goto("/dashboard");
    await page.locator(".pond-switcher").tap();
    const input = page.getByRole("searchbox");
    await input.fill("D6");
    await input.press("Enter");
    const pond = page.locator('[data-pond-code="D6"]');
    await expect(pond).toHaveAttribute("aria-pressed", "true");
    await expect(pond).toBeInViewport({ ratio: 0.9 });
    const start = await pond.boundingBox();
    if (!start) throw new Error("找不到 D6");
    const checkFrame = async () => {
      await expect(page.locator(".ruler-track")).toBeInViewport({ ratio: 0.99 });
      await expect(page.locator(".peek-data")).toBeInViewport({ ratio: 0.99 });
      await expect(page.locator(".peek-expand")).toContainText("D6");
      expect(
        await page.evaluate(() => {
          const strip = document.querySelector(".pond-peek")!;
          const tabs = document.querySelector(".tab-bar")!;
          return (
            strip.scrollHeight <= strip.clientHeight + 1 &&
            strip.getBoundingClientRect().bottom <= tabs.getBoundingClientRect().top + 1 &&
            document.documentElement.scrollHeight <= innerHeight + 1 &&
            document.documentElement.scrollWidth <= innerWidth + 1
          );
        }),
      ).toBe(true);
    };
    for (const [width, height] of [
      [844, 390],
      [568, 320],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await expect(pond).toBeInViewport({ ratio: 0.8 });
      await checkFrame();
    }
    await expect
      .poll(async () => {
        const back = await pond.boundingBox();
        return back ? Math.hypot(start.x - back.x, start.y - back.y) : Infinity;
      })
      .toBeLessThan(2);
    await page.setViewportSize({ width: 568, height: 320 });
    await page.locator(".time-link").tap();
    await expect(page.locator("#header-actions .return-live")).toBeVisible();
    await expect(page.locator(".replay .plan-scroll")).toBeVisible();
    await checkFrame();
    await page.locator(".return-live").tap();
    await expect(pond).toBeInViewport({ ratio: 0.8 });
  });

  test("搜尋選擇池號後登記跟隨，切入紙單不留下原抽屜", async ({ page }) => {
    await page.goto("/ponds");
    const search = page.getByRole("button", { name: "搜尋池號或批次" });
    await search.tap();
    const input = page.getByRole("searchbox");
    await input.fill("D6");
    await input.press("Enter");
    const entry = page.getByRole("button", { name: /登記 · 快速新增 D6/ });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await entry.tap();
    const tray = page.getByRole("dialog", { name: "D6 · 登記作業" });
    await expect(tray).toBeVisible();
    await tray.getByRole("link", { name: "作業流程" }).tap();
    await page.getByRole("link", { name: "全場巡水" }).tap();
    await page.getByRole("link", { name: "列印水質紀錄紙單" }).tap();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await visit(page, "/ponds");
    await expect(entry).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});

test("滑動時間軸放開才讀取，回看可定位到秒並返回即時", async ({ page }) => {
  const hits: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/v1/history")) hits.push(r.url());
  });
  await page.goto("/dashboard");
  const track = page.locator(".ruler-track input");
  await expect(track).toHaveValue("168");
  const box = await track.boundingBox();
  if (!box) throw new Error("無時間軸");
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.85, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.52, y, { steps: 6 });
  await expect(page.locator(".tick-tag")).toBeVisible();
  expect(hits).toEqual([]);
  await page.mouse.up();
  await expect(page.locator(".replay .plan-stage")).toBeVisible();
  expect(hits).toHaveLength(1);
  for (const n of [30, 180]) {
    await choose(page.getByLabel("時間軸範圍"), String(n));
    await expect(track).toHaveAttribute("max", n === 30 ? "120" : "180");
  }
  await page.locator(".moment-button").click();
  await pickDate(page.getByLabel("日期（台北）"), "2025-12-02");
  await setClock(page, "19:29:47");
  await page.getByRole("button", { name: "前往", exact: true }).click();
  await expect(page.locator(".moment-button time")).toHaveText("2025-12-02 19:29:47");
  await page.locator(".return-live").click();
  await expect(page.locator(".inspector-id")).toBeVisible();
  await expect(page.locator(".entry-action")).toHaveCount(0);
});

test("鍵盤搜尋還原焦點，外觀跨次開啟保留，尊重減少動態", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dashboard");
  const find = page.locator(".pond-switcher");
  await find.focus();
  await page.keyboard.press("Control+k");
  const input = page.getByRole("searchbox");
  await expect(input).toBeFocused();
  await input.fill("NR2");
  await input.press("ArrowDown");
  await expect(page.getByRole("option", { selected: true })).toHaveCount(1);
  await input.press("Escape");
  await expect(find).toBeFocused();
  const root = page.locator("html");
  const bar = page.locator('meta[name="theme-color"]');
  await expect(bar).toHaveAttribute("content", "#000000");
  await expect(page.locator(".masthead")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.locator(".rail")).toHaveCSS("background-color", "rgb(28, 28, 31)");
  for (const selector of ["html", ".field-workspace", ".field-detail", ".field-canvas"]) {
    await expect(page.locator(selector)).toHaveCSS("background-color", "rgb(0, 0, 0)");
  }
  await page.locator(".account").click();
  await page.getByRole("button", { name: "亮色" }).click();
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect(bar).toHaveAttribute("content", "#f6f5f2");
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "light");
  await page.locator(".account").click();
  await expect(bar).toHaveAttribute("content", "#f6f5f2");
  await page.getByRole("button", { name: "純黑" }).click();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(bar).toHaveAttribute("content", "#000000");
  await page.reload();
  await expect(page.locator(".field-canvas")).toHaveCSS("background-color", "rgb(0, 0, 0)");
});

test("舊版雙色偏好會全頁套用純黑，列印仍用白紙", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("field.appearance", "split"));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");
  for (const selector of ["html", ".masthead", ".field-canvas", ".pond-peek", ".tab-bar"]) {
    await expect(page.locator(selector)).toHaveCSS("background-color", "rgb(0, 0, 0)");
  }
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("html")).toHaveCSS("background-color", "rgb(255, 255, 255)");
});

test("立體圖切頁後沿用原場景，平面與立體共用池位", async ({ page }) => {
  await page.goto("/dashboard");
  // A machine without a GPU still exercises the fallback test below.
  const webgl = await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
  test.skip(!webgl, "沒有 WebGL2");
  const canvas = page.locator(".site-figure[data-rendered] canvas.site-model");
  await expect(canvas).toHaveCount(1, { timeout: 12000 });
  const initial = await canvas.elementHandle();
  if (!initial) throw new Error("找不到場圖");
  await visit(page, "/records");
  await expect(page.locator(".log-row").first()).toBeVisible();
  expect(await initial.evaluate((el) => el.isConnected)).toBe(false);
  await visit(page, "/dashboard");
  await expect(canvas).toHaveCount(1);
  expect(await initial.evaluate((el) => el.isConnected)).toBe(true);
  // A cached 3D view must not flash the vector preview over the canvas.
  for (const selector of [".site-model", ".plan-structure", ".plan-tank"]) {
    await expect(page.locator(selector).first()).toHaveCSS("transition-duration", "0s");
  }
  await page.getByRole("button", { name: "平面", exact: true }).click();
  await page.locator('[data-pond-code="NR1-3"]').click();
  await page.getByRole("button", { name: "立體", exact: true }).click();
  await expect(canvas).toHaveCount(1);
  await expect(page.locator('[data-pond-code="NR1-3"]')).toHaveAttribute("aria-pressed", "true");
  expect(await initial.evaluate((el) => el.isConnected)).toBe(true);
  await initial.dispose();
});

test("窄螢幕排序與搜尋顯示完整池列，按 Enter 開啟排序後第一列", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 620 });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "清單", exact: true }).click();
  const sort = page.getByLabel("清單排序");
  await choose(sort, "count");
  await page.getByRole("button", { name: "改為遞減" }).click();
  const query = page.getByRole("searchbox");
  await query.fill("NR");
  const first = page.locator(".stream-pond").first();
  await expect(first).toContainText("NR");
  const code = await first.locator("strong").innerText();
  await expect(page.locator(".pond-stream")).toBeVisible();
  expect(
    await page.locator(".pond-stream").evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await query.press("Enter");
  await expect(page.getByRole("dialog", { name: code + " 池況" })).toBeVisible();
});

test("放著一班後，場域回看採用操作當下的時間，拖動中不飄移", async ({ page }) => {
  const time = (s: string) => new Date("2026-11-03T" + s + "+08:00");
  await page.clock.setFixedTime(time("01:00:00"));
  await page.goto("/dashboard");
  const open = page.locator(".time-link");
  await expect(open).toBeVisible();
  await page.clock.setFixedTime(time("08:05:32"));
  await open.click();
  const shown = page.locator(".moment-button time");
  await expect(shown).toHaveText("2026-11-03 08:05:32");
  await page.locator(".return-live").click();
  const track = page.locator(".ruler-track input");
  await expect(open).toBeVisible();
  await page.clock.setFixedTime(time("14:06:17"));
  await track.focus();
  await track.press("ArrowLeft");
  await page.clock.setFixedTime(time("14:06:31"));
  await track.press("Enter");
  await expect(shown).toHaveText("2026-11-03 13:06:17");
});

test("各池先顯示有資料的趨勢，切換後記住各自選擇", async ({ page }) => {
  await page.goto("/dashboard");
  const panel = page.getByRole("group", { name: "趨勢項目" });
  const metric = (name: string) => panel.getByRole("button", { name, exact: true });
  await expect(metric("均重")).toHaveAttribute("aria-pressed", "true");
  await page.locator('[data-pond-code="M1"]').click();
  await expect(metric("水溫")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".preview-samples")).toBeVisible();
  await metric("溶氧").click();
  await page.locator('[data-pond-code="NR2-3"]').click();
  await expect(metric("均重")).toHaveAttribute("aria-pressed", "true");
  await page.locator('[data-pond-code="M1"]').click();
  await expect(metric("溶氧")).toHaveAttribute("aria-pressed", "true");
});
