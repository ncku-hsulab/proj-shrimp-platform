import { expect, test, type Locator, type Page } from "@playwright/test";
import { openSettings } from "./location";
import AxeBuilder from "@axe-core/playwright";

const button = (root: Page | Locator, name: string) =>
  root.getByRole("button", { name, exact: true });
const dial = (page: Page) => page.getByRole("dialog").last();

async function settled(page: Page) {
  await page.waitForFunction(() => {
    const dialog = document.querySelector('[role="dialog"]:last-of-type');
    if (!dialog) return false;
    const style = getComputedStyle(dialog);
    return (
      style.opacity === "1" &&
      (style.transform === "none" || new DOMMatrix(style.transform).isIdentity)
    );
  });
}

async function noFrames(controls: Locator) {
  expect(await controls.count()).toBeGreaterThan(0);
  expect(
    await controls.evaluateAll((nodes) =>
      nodes.flatMap((el) => {
        const style = getComputedStyle(el);
        if (style.borderTopWidth === "0px" || style.borderTopColor === "rgba(0, 0, 0, 0)")
          return [];
        return [el.outerHTML.slice(0, 100)];
      }),
    ),
  ).toEqual([]);
}

async function checkAccessibility(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    results.violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])]),
  ).toEqual([]);
}

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((e) => e.message)).toEqual([]);
});

test.describe("直向操作", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("點搜尋、取消和定位不拉伸按鈕，觸控返回不殘留焦點圈", async ({ page }) => {
    await page.goto("/dashboard");
    const open = button(page, "搜尋池號或批次");
    await expect(open).toBeVisible();
    const before = await open.boundingBox();
    await open.tap();
    await expect(page.getByRole("searchbox")).toBeFocused();
    await settled(page);
    await checkAccessibility(page);
    // The trigger is still painted under the modal, which intentionally hides
    // its background from assistive technology while the focus is trapped.
    expect(await page.locator(".pond-switcher").boundingBox()).toEqual(before);
    await button(page, "取消搜尋").tap();
    await expect(dial(page)).toHaveCount(0);
    await expect(open).toHaveCSS("outline-style", "none");
    await open.tap();
    await page.getByRole("searchbox").fill("M1");
    await page.getByRole("option").first().tap();
    await expect(dial(page)).toHaveCount(0);
    await expect(page.locator(".peek-expand")).toContainText("M1");
    await expect(open).toHaveCSS("outline-style", "none");
    expect(await open.boundingBox()).toEqual(before);
    expect(
      await page
        .locator(".map-tools")
        .evaluate(
          (node) =>
            node.getBoundingClientRect().top >=
            document.querySelector(".plan-scroll")!.getBoundingClientRect().bottom,
        ),
    ).toBe(true);
  });

  test("池況首屏留出地圖，手指讀取趨勢，展開水質後可登記", async ({ page }) => {
    await page.goto("/ponds");
    await page.locator(".desk-ponds").getByRole("button", { name: /^M1 / }).click();
    const panel = dial(page);
    await expect(panel.getByRole("heading", { name: "M1 池況" })).toBeVisible();
    await expect(panel.locator(".trend-value")).toBeVisible();
    await settled(page);
    const body = panel.locator(".dialog-body");
    expect(await body.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    const bounds = await panel.boundingBox();
    expect(bounds?.y).toBeGreaterThan(144);
    await expect(panel.locator(".trend-plot")).toBeInViewport({ ratio: 0.99 });
    const reading = panel.locator(".trend-value time");
    const latest = await reading.getAttribute("datetime");
    expect(latest).toBeTruthy();
    await panel.locator(".trend-plot").tap({ position: { x: 7, y: 45 } });
    await expect(panel.locator(".trend-cursor")).toHaveCSS("stroke-width", "1px");
    await expect(reading).not.toHaveAttribute("datetime", latest!);
    const details = panel.getByRole("button", { name: /最近水質/ });
    await details.tap();
    await expect(reading).toHaveAttribute("datetime", latest!);
    await expect(panel.locator(".readings")).toBeVisible();
    await expect(details).toHaveAttribute("aria-expanded", "true");
    await expect(button(panel, "測水質")).toBeInViewport({ ratio: 1 });
    await button(panel, "測水質").tap();
    const form = page.getByRole("dialog", { name: "水質量測" });
    const ph = form.locator('input[name="ph"]');
    await expect(ph).toBeVisible();
    await expect(form).toHaveCSS("opacity", "1");
    await noFrames(form.locator("input:not([hidden]),.choice-trigger,.date-trigger,.btn"));
    await ph.fill("0");
    await expect(ph).toHaveValue("0");
    await expect(form.locator('[name="temperature"]')).toHaveValue("");
    await expect(form.locator(".field-list").first().locator(".field:focus-within")).toHaveCount(1);
    await checkAccessibility(page);
    await button(form, "取消").tap();
    await expect(form).toHaveCount(0);
    await expect(details).toHaveAttribute("aria-expanded", "true");
    await expect(button(panel, "測水質")).toHaveCSS("outline-style", "none");
  });
});

test("桌機不預留品牌列，搜尋選取隨鍵盤捲動且返回焦點可見", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dashboard");
  const open = button(page, "搜尋池號或批次");
  await expect(open).toBeVisible();
  await expect(page.getByRole("navigation", { name: "分析導覽" })).toBeVisible();
  await expect(page.locator(".masthead")).toHaveAttribute("data-layout", "canvas");
  await expect(page.locator(".rail")).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      page.locator(".field-workspace").evaluate((el) => {
        const b = el.getBoundingClientRect();
        return Math.max(
          Math.abs(b.left),
          Math.abs(b.top),
          Math.abs(b.bottom - innerHeight),
          Math.abs(b.right - innerWidth),
        );
      }),
    )
    .toBeLessThanOrEqual(1);
  const view = page.locator(".field-head .segments");
  await expect(view).toBeInViewport({ ratio: 1 });
  expect(
    await view.evaluate((el) => {
      const b = el.getBoundingClientRect();
      const rail = document.querySelector(".rail")!.getBoundingClientRect();
      const detail = document.querySelector(".field-detail")!.getBoundingClientRect();
      const head = el.parentElement!.getBoundingClientRect();
      return (
        b.left > rail.right &&
        b.right < detail.left &&
        Math.abs(b.left + b.width / 2 - (head.left + head.width / 2)) < 1
      );
    }),
  ).toBe(true);
  await open.focus();
  await open.press("Enter");
  const find = page.getByRole("searchbox");
  await find.fill("NR");
  await find.press("ArrowUp");
  const option = page.getByRole("option", { selected: true });
  await expect(option).toBeInViewport({ ratio: 0.98 });
  await expect
    .poll(async () =>
      option.evaluate((node) => {
        const list = node.closest('[role="listbox"]')!;
        const active = list.querySelector(".choice-cursor");
        return active
          ? Math.abs(active.getBoundingClientRect().top - node.getBoundingClientRect().top)
          : 999;
      }),
    )
    .toBeLessThan(1);
  await expect(find).toBeFocused();
  await expect(find).toHaveAttribute("aria-activedescendant", (await option.getAttribute("id"))!);
  await find.press("Escape");
  await expect(open).toBeFocused();
  await expect(open).toHaveCSS("outline-style", "solid");
  const slider = page.locator(".mini-plot input[type=range]");
  await slider.focus();
  await slider.press("Home");
  await expect(slider).toHaveValue("1");
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("2");
  await slider.press("End");
  await expect(slider).toHaveValue((await slider.getAttribute("max"))!);
  await slider.press("Enter");
  await expect(page.getByRole("heading", { name: "池期報表", exact: true })).toBeVisible();
});

test("降低透明度時取消模糊，切換純黑與亮色後欄位和次要按鈕仍靠底色分層", async ({ page }) => {
  const client = await page.context().newCDPSession(page);
  await client.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
  });
  await page.goto("/dashboard");
  for (const mode of ["純黑", "亮色"]) {
    await openSettings(page);
    await button(page, mode).click();
    await button(page, "完成").click();
    await expect(dial(page)).toHaveCount(0);
    await expect(page.locator(".map-tools")).toHaveCSS("backdrop-filter", "none");
    await page.goto("/ponds");
    await button(page, "測水質").click();
    await expect(page.locator(".dialog-scrim")).toHaveCSS("backdrop-filter", "none");
    await settled(page);
    const form = dial(page);
    await noFrames(form.locator("input:not([hidden]),.choice-trigger,.date-trigger,.btn"));
    const colors = await form.evaluate((el) =>
      [".field-list", ".dialog-head .icon-btn"].map(
        (sel) => getComputedStyle(el.querySelector(sel)!).backgroundColor,
      ),
    );
    for (const color of colors) {
      expect(color).not.toEqual("rgba(0, 0, 0, 0)");
      expect(color).not.toEqual(await form.evaluate((el) => getComputedStyle(el).backgroundColor));
    }
    await page.keyboard.press("Escape");
    await expect(dial(page)).toHaveCount(0);
    await page.goto("/dashboard");
  }
});

test("鍵盤推高可視範圍時能選搜尋結果、看見輸入欄及儲存鍵", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Simulate the pan and resize reported by a mobile keyboard. The document
  // viewport and therefore the field map must keep their original height.
  await page.addInitScript(() => {
    if (window !== window.top) return;
    Object.defineProperties(window.visualViewport!, {
      height: {
        configurable: true,
        get: () => Number(document.documentElement?.dataset.vh) || window.innerHeight,
      },
      offsetTop: {
        configurable: true,
        get: () => Number(document.documentElement?.dataset.shift) || 0,
      },
    });
  });
  const resize = (height: number, shift = 0) =>
    page.evaluate(
      ([h, y]) => {
        document.documentElement.dataset.vh = String(h);
        document.documentElement.dataset.shift = String(y);
        window.visualViewport!.dispatchEvent(new Event("resize"));
      },
      [height, shift] as const,
    );
  await page.goto("/ponds");
  await button(page, "搜尋池號或批次").click();
  const find = page.getByRole("searchbox");
  await find.fill("NR");
  await settled(page);
  await resize(330, 20);
  await expect(page.locator(".lookup-veil[data-keyboard]")).toBeVisible();
  await expect
    .poll(() => dial(page).evaluate((el) => el.getBoundingClientRect().bottom))
    .toBeLessThanOrEqual(350);
  await find.press("ArrowUp");
  await expect(page.getByRole("option", { selected: true })).toBeInViewport({ ratio: 0.98 });
  await resize(844);
  await expect(page.locator(".lookup-veil[data-keyboard]")).toHaveCount(0);
  await find.press("Escape");
  await expect(dial(page)).toHaveCount(0);
  await page.locator(".quick-entry").click();
  await button(dial(page), "測水質").click();
  const note = dial(page).getByRole("textbox", { name: "備註" });
  await expect(note).toBeVisible();
  await settled(page);
  await note.focus();
  await resize(315, 45);
  await expect(page.locator(".dialog-veil[data-keyboard]")).toBeVisible();
  await expect(note).toBeInViewport({ ratio: 0.99 });
  await expect(note).toBeFocused();
  const save = button(dial(page), "儲存紀錄");
  await expect
    .poll(() => save.evaluate((el) => el.getBoundingClientRect().bottom))
    .toBeLessThanOrEqual(360);
  await resize(844);
  await expect(page.locator(".dialog-veil[data-keyboard]")).toHaveCount(0);
  await expect(note).toBeInViewport({ ratio: 0.99 });
  await expect(save).toBeInViewport({ ratio: 1 });
});

test("橫向小螢幕首次打開能完整讀取趨勢，橫直切換保留池位", async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto("/p/annan/M1");
  const panel = dial(page);
  await expect(panel.locator(".trend-plot")).toBeVisible();
  await settled(page);
  for (const [width, height] of [
    [568, 320],
    [390, 844],
    [844, 390],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(panel.getByRole("heading", { name: "M1 池況" })).toBeVisible();
    await expect(panel.locator(".trend-plot")).toBeInViewport({ ratio: 0.99 });
    await expect
      .poll(() => panel.locator(".dialog-body").evaluate((el) => el.scrollHeight - el.clientHeight))
      .toBeLessThanOrEqual(1);
    await expect(button(panel, "測水質")).toHaveCount(0);
    await expect(button(panel, "池期報表")).toBeInViewport({ ratio: 1 });
  }
});

test("系統強制色彩時，焦點隨整列移動，自訂選擇器保留清楚的選取與焦點", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/ponds");
  await page.locator(".desk-ponds").getByRole("button", { name: /^M1 / }).click();
  await button(dial(page), "測水質").click();
  const form = page.getByRole("dialog", { name: "水質量測" });
  const picker = form.locator(".choice-trigger").first();
  await picker.click();
  const chosen = page.getByRole("option", { selected: true });
  await expect(chosen).toBeVisible();
  await expect(chosen).toHaveCSS("forced-color-adjust", "none");
  await page.keyboard.press("Escape");
  await expect(page.locator(".picker-surface")).toHaveCount(0);
  await picker.focus();
  await expect(picker).toHaveCSS("outline-width", "3px");
  const temperature = form.locator('input[name="temperature"]');
  const ph = form.locator('input[name="ph"]');
  const row = (name: string) =>
    form.locator(".field-list .field").filter({ has: page.locator('input[name="' + name + '"]') });
  await temperature.focus();
  await expect(row("temperature")).toHaveCSS("outline-width", "3px");
  await temperature.press("Tab");
  const mode = form.getByLabel("pH 記錄方式");
  await expect(mode).toBeFocused();
  await expect(mode).toHaveCSS("outline-width", "3px");
  await mode.press("Tab");
  await expect(ph).toBeFocused();
  await expect(ph).toHaveCSS("outline-style", "none");
  await expect(row("ph")).toHaveCSS("outline-style", "solid");
  await expect(row("ph")).toHaveCSS("outline-width", "3px");
  await expect(row("temperature")).toHaveCSS("outline-style", "none");
});

test.describe("延遲載入歷史資料", () => {
  test.use({ serviceWorkers: "block" });
  for (const width of [390, 1024]) {
    test("首次回看保留池位，資料到達前不顯示即時尾數或量測 · " + width, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      let release!: () => void;
      const hold = new Promise<void>((resolve) => {
        release = resolve;
      });
      let reads = 0;
      await page.route("**/api/v1/history/**", async (route) => {
        reads++;
        await hold;
        await route.continue();
      });
      await page.goto("/dashboard");
      const position = page.locator(".pond-peek .peek-expand b");
      const code = await page
        .locator('.plan-pond[aria-pressed="true"]')
        .getAttribute("data-pond-code");
      expect(code).toBeTruthy();
      const liveMap = await page.locator(".plan-scroll").boundingBox();
      await page.locator(".time-link").click();
      const frame = page.locator(".replay .plan-stage");
      const marker = frame.locator('[data-pond-code="' + code + '"]');
      const ruler = page.locator(".replay .history-ruler");
      try {
        await expect(page.locator(".snapshot-status")).toBeVisible();
        await expect(frame).toBeVisible();
        await expect(marker).toHaveAttribute("data-status", "unknown");
        await expect(frame.locator(".map-beacon")).toBeEmpty();
        await expect(page.locator(".peek-amount,.readings,.at-time")).toHaveCount(0);
        if (width === 390) await expect(position).toHaveText(code!);
        const map = page.locator(".replay .plan-scroll");
        const height = (await map.boundingBox())!.height;
        expect(Math.abs(height - liveMap!.height)).toBeLessThan(2);
        const top = (await ruler.boundingBox())!.y;
        release();
        await expect(page.locator(".snapshot-status")).toHaveCount(0);
        await expect(marker).not.toHaveAttribute("data-status", "unknown");
        await expect(page.locator(width === 390 ? ".peek-amount" : ".at-time")).toContainText("尾");
        expect(Math.abs((await map.boundingBox())!.height - height)).toBeLessThan(2);
        expect(Math.abs((await ruler.boundingBox())!.y - top)).toBeLessThan(2);
        expect(reads).toBe(1);
      } finally {
        release();
      }
    });
  }
});
