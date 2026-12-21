import { expect, test, type Page } from "@playwright/test";
import { openSettings } from "./location";

// Border-box checks miss baseline drift from fallback CJK faces. Compare the
// pixels with the same controls rendered without ink, at two physical pixels
// per CSS pixel. This keeps the test independent of colour and screenshots.
async function alignment(page: Page, selectors: string[]) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([
      document.fonts.load('500 13px "Field TC"', "養殖場"),
      document.fonts.load('500 13px "Field Latin"', "123"),
    ]);
  });
  const zones = await page.evaluate((selectors) => {
    const result: Array<{
      selector: string;
      label: string;
      part: string;
      y: number;
      x0: number;
      x1: number;
      top: number;
      bottom: number;
      geometry: number;
    }> = [];
    const painted = (node: Element) =>
      node.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    for (const selector of selectors) {
      const controls = Array.from(document.querySelectorAll<HTMLElement>(selector));
      for (const control of controls) {
        const b = control.getBoundingClientRect();
        if (!painted(control) || !b.width || !b.height || b.top < 0 || b.bottom > innerHeight)
          continue;
        const label = control.innerText.trim().replace(/\s+/g, " ");
        // Only the active item in a collapsed rail stacks a caption below its
        // symbol. Check the pair against the control, then each ink run inside
        // its own line, so the two cannot accidentally mask one another.
        // The phone tab bar stacks every item the same way.
        const tab = control.matches(".tab-bar *");
        const caption = control.querySelector(tab ? ".tab-caption" : ".nav-caption");
        const stacked = caption && painted(caption) ? caption.getBoundingClientRect() : null;
        const symbol = stacked
          ? control.querySelector(".nav-symbol")!.getBoundingClientRect()
          : null;
        if (stacked && symbol) {
          const middle = b.left + b.width / 2;
          const drift = Math.max(
            Math.abs(symbol.left + symbol.width / 2 - middle),
            Math.abs(stacked.left + stacked.width / 2 - middle),
            Math.abs((symbol.top + stacked.bottom) / 2 - (b.top + b.height / 2)),
          );
          if (
            drift > 1 ||
            symbol.bottom > stacked.top ||
            symbol.top < b.top ||
            stacked.bottom > b.bottom
          )
            throw new Error("側欄圖示與短標題未對齊 " + label);
        }
        const record = (r: DOMRect, part: string) => {
          if (r.width < 2 || r.height < 2) return;
          const line = (part === "圖示" ? symbol : stacked) ?? b;
          const y = line.top + line.height / 2;
          result.push({
            selector,
            label,
            part,
            y,
            x0: r.left,
            x1: r.right,
            top: line.top,
            bottom: line.bottom,
            geometry: r.top + r.height / 2 - y,
          });
        };
        const nodes = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
        for (let n = nodes.nextNode(); n; n = nodes.nextNode()) {
          if (
            !/[\u3400-\u9fff]/u.test(n.textContent ?? "") ||
            n.parentElement?.closest("select,.sr-only") ||
            (n.parentElement && !painted(n.parentElement))
          )
            continue;
          const r = document.createRange();
          r.selectNodeContents(n);
          record(r.getBoundingClientRect(), "文字");
        }
        for (const icon of control.querySelectorAll("svg.lucide"))
          if (painted(icon)) record(icon.getBoundingClientRect(), "圖示");
      }
    }
    return result;
  }, selectors);
  const shot = async (style?: string) =>
    (await page.screenshot({ scale: "device", animations: "disabled", style })).toString("base64");
  const ink = await shot();
  // Keep the corner chevron painted in both images. Its intentional offset
  // overlaps the last pixel of the monogram, outside its own text baseline.
  const bare = await shot(
    "*{-webkit-text-fill-color:transparent!important;text-shadow:none!important}svg.lucide:not(.site-switch > svg){visibility:hidden!important}",
  );
  return page.evaluate(
    async ({ ink, bare, zones }) => {
      const dpr = devicePixelRatio;
      async function pixels(data: string) {
        const img = new Image();
        img.src = "data:image/png;base64," + data;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, img.width, img.height);
      }
      const a = await pixels(ink),
        b = await pixels(bare);
      return zones.map(({ selector, label, part, y, x0, x1, top, bottom, geometry }) => {
        let min = Infinity,
          max = -Infinity;
        for (let row = Math.ceil(top * dpr); row < Math.floor(bottom * dpr); row++) {
          for (let col = Math.floor(x0 * dpr); col < Math.ceil(x1 * dpr); col++) {
            const n = (row * a.width + col) * 4;
            const contrast = Math.max(
              ...[0, 1, 2].map((i) => Math.abs(a.data[n + i] - b.data[n + i])),
            );
            if (contrast < 34) continue;
            min = Math.min(min, row);
            max = Math.max(max, row);
          }
        }
        return {
          selector,
          label,
          part,
          geometry: +geometry.toFixed(2),
          offset: +((min + max + 1) / (2 * dpr) - y).toFixed(2),
        };
      });
    },
    { ink, bare, zones },
  );
}
test.use({ deviceScaleFactor: 2, reducedMotion: "reduce" });
for (const width of [390, 1440]) {
  test("繁中、圖示與按鈕實際中心 · " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 880 });
    await page.goto("/dashboard");
    await expect(page.locator(".zone-locator")).toBeVisible();
    const list = [
      ...(width === 390 ? [] : [".account"]),
      ".site-badge",
      ".pond-switcher",
      width === 390 ? ".plan-controls .segments button" : ".field-head .segments button",
      ".zone-locator",
      ...(width === 390
        ? [".brief-scope"]
        : [".bar-tabs > .nav-link", ".header-tools .home-link", ".rail-toggle"]),
    ];
    if (width === 1440)
      await expect(page.locator(".bar-tabs > .active .nav-caption")).toHaveCSS("opacity", "1");
    const map = await alignment(page, list);
    if (width === 1440) {
      const symbols = map.filter((m) => m.selector === ".bar-tabs > .nav-link");
      expect(symbols.filter((m) => m.part === "圖示")).toHaveLength(5);
      expect(symbols.filter((m) => m.part === "文字")).toHaveLength(1);
    }
    await openSettings(page);
    await expect(page.locator(".dialog")).toHaveCSS("opacity", "1");
    const appearance = await alignment(page, [".appearance .segments button"]);
    for (const label of ["純黑", "亮色"]) {
      expect(
        appearance.filter((measure) => measure.label === label).map((measure) => measure.part),
      ).toEqual(["文字", "圖示"]);
    }
    await page.goto("/records");
    await expect(page.locator(".log-row").first()).toBeVisible();
    if (width === 1440) {
      await page.getByRole("button", { name: "展開側欄" }).click();
      await page.mouse.move(600, 120);
      await expect(page.locator(".masthead[data-expanded]")).toHaveCount(1);
      await expect(page.locator(".bar-tabs > .active .nav-text")).toHaveCSS("opacity", "1");
    }
    const ledger = await alignment(page, [
      width === 390 ? ".work-menu" : ".bar-tabs > .nav-link",
      ...(width === 1440
        ? [".site-caption", ".header-tools .home-link", ".rail-toggle", ".account"]
        : []),
      width === 390 ? "#header-actions .btn" : ".ledger-heading .btn",
      ".filter-toggle",
    ]);

    if (width === 1440) {
      const rows = ledger.filter((m) => m.selector === ".bar-tabs > .nav-link");
      expect(rows.filter((m) => m.part === "文字")).toHaveLength(4);
      expect(rows.filter((m) => m.part === "圖示")).toHaveLength(4);
      await page.getByRole("button", { name: "基本資料" }).click();
      await expect(page.locator(".bar-links")).toBeVisible();
      await expect(page.locator(".bar-links")).toHaveCSS("opacity", "1");
      const items = await alignment(page, [".bar-links .nav-link"]);
      expect(
        items.filter((item) => item.label === "餌料與添加劑").map((item) => item.part),
      ).toEqual(["文字", "圖示"]);
      ledger.push(...items);
    }
    await page.goto("/ponds");
    const actions = width === 390 ? [".quick-entry"] : [".entry-action", ".rounds-action"];
    await expect(page.locator(actions[0]!)).toBeVisible();
    ledger.push(...(await alignment(page, actions)));
    for (const selector of [...list, ...actions])
      expect(
        [...map, ...ledger].some((measure) => measure.selector === selector),
        selector,
      ).toBe(true);

    const bad = [...map, ...ledger, ...appearance].filter(
      ({ part, offset, geometry }) =>
        !Number.isFinite(offset) ||
        Math.abs(offset) > 1.35 ||
        (part === "圖示" && Math.abs(geometry) > 0.65),
    );
    expect(bad).toEqual([]);
  });
}

test("小螢幕及橫拿手機不會因搜尋框或日期元件而縮小字級", async ({ page }) => {
  for (const [route, width, height] of [
    ["/batches", 390, 844],
    ["/logbook", 844, 390],
    ["/transfers", 768, 1024],
    ["/records", 844, 390],
    ["/breeding", 844, 390],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(route);
    await expect(page.getByRole("searchbox").first(), route).toBeVisible();
    const small = await page
      .locator(
        'input:visible:not([type="checkbox"], [type="radio"], [type="range"], [type="file"]),.choice-trigger:visible,.date-trigger:visible,textarea:visible',
      )
      .evaluateAll((nodes) =>
        nodes.flatMap((el) => {
          const style = getComputedStyle(el);
          return style.opacity !== "0" && parseFloat(style.fontSize) < 16
            ? [
                [
                  el.getAttribute("aria-label") ?? el.getAttribute("placeholder") ?? el.tagName,
                  style.fontSize,
                ],
              ]
            : [];
        }),
      );
    expect(small, route).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      route,
    ).toBeLessThanOrEqual(width);
  }
});
