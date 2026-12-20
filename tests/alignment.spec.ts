import { expect, test, type Page } from "@playwright/test";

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
    for (const selector of selectors) {
      const controls = Array.from(document.querySelectorAll<HTMLElement>(selector));
      for (const control of controls) {
        const b = control.getBoundingClientRect();
        if (!b.width || !b.height || b.top < 0 || b.bottom > innerHeight) continue;
        const label = control.innerText.trim().replace(/\s+/g, " ");
        const y = b.y + b.height / 2;
        const record = (r: DOMRect, part: string) => {
          if (r.width < 2 || r.height < 2) return;
          result.push({
            selector,
            label,
            part,
            y,
            x0: r.left,
            x1: r.right,
            top: b.top,
            bottom: b.bottom,
            geometry: r.top + r.height / 2 - y,
          });
        };
        const nodes = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
        for (let n = nodes.nextNode(); n; n = nodes.nextNode()) {
          if (
            !/[\u3400-\u9fff]/u.test(n.textContent ?? "") ||
            n.parentElement?.closest("select,.sr-only") ||
            (n.parentElement && getComputedStyle(n.parentElement).visibility === "hidden")
          )
            continue;
          const r = document.createRange();
          r.selectNodeContents(n);
          record(r.getBoundingClientRect(), "文字");
        }
        for (const icon of control.querySelectorAll("svg.lucide"))
          record(icon.getBoundingClientRect(), "圖示");
      }
    }
    return result;
  }, selectors);
  const shot = async (style?: string) =>
    (await page.screenshot({ scale: "device", animations: "disabled", style })).toString("base64");
  const ink = await shot();
  const bare = await shot(
    "*{-webkit-text-fill-color:transparent!important;text-shadow:none!important}svg.lucide{visibility:hidden!important}",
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
      ".account",
      ".site-caption",
      ".pond-switcher",
      ".plan-controls .segments button",
      ".zone-locator",
      ...(width === 390
        ? [".home-link", ".brief-scope"]
        : [".bar-tabs > .nav-link", ".tool-dock .home-link"]),
    ];
    const map = await alignment(page, list);
    await page.locator(".account").click();
    await expect(page.locator(".dialog")).toHaveCSS("opacity", "1");
    const appearance = await alignment(page, [".appearance .segments button"]);
    for (const label of ["純黑", "亮色"]) {
      expect(
        appearance.filter((measure) => measure.label === label).map((measure) => measure.part),
      ).toEqual(["文字", "圖示"]);
    }
    await page.goto("/records");
    await expect(page.locator(".log-row").first()).toBeVisible();
    const ledger = await alignment(page, [
      width === 390 ? ".work-menu" : ".bar-tabs > .nav-link",
      ".account",
      ".ledger-heading .btn",
      ".filter-toggle",
    ]);

    if (width === 1440) {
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
        'input:visible:not([type="checkbox"], [type="radio"], [type="range"], [type="file"]),select:visible,textarea:visible',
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
