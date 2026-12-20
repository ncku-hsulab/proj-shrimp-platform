import { pickDate } from "./controls";
import { expect, test, type Locator, type Page } from "@playwright/test";

test.use({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });

async function openSheet(page: Page) {
  await page.locator(".quick-entry").tap();
  const sheet = page.locator(".dialog");
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveCSS("transform", "none");
  await expect(sheet.locator(".sheet-grip")).toBeVisible();
  return sheet;
}

async function swipe(sheet: Locator, distance: number) {
  const page = sheet.page();
  const controller = await page.context().newCDPSession(page);
  const bounds = await sheet.locator(".sheet-grip").boundingBox();
  if (!bounds) throw new Error("找不到拖曳區");
  const x = Math.round(bounds.x + bounds.width / 2);
  for (let i = 0; i <= 6; i++) {
    const y = Math.round(bounds.y + 12 + (i * distance) / 6);
    await controller.send("Input.dispatchTouchEvent", {
      type: i === 0 ? "touchStart" : "touchMove",
      touchPoints: [{ x, y }],
    });
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
  }
  await controller.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await controller.detach();
}

// Observe the actual rendered panel, including its ancestors. A transparent
// parent makes a sheet disappear even if the panel's own opacity is 1.
async function track(sheet: Locator) {
  return sheet.evaluateHandle((node) => {
    const veil = node.closest(".dialog-veil")!;
    const backdrop = veil.querySelector(".dialog-scrim")!;
    const origin = node.getBoundingClientRect();
    const frames: { position: number; opacity: number; shade: number; closing: boolean }[] = [];
    const observer = new MutationObserver(() => {
      if (!node.isConnected) {
        observer.disconnect();
        return;
      }
      frames.push({
        position: (node.getBoundingClientRect().top - origin.top) / origin.height,
        opacity: Number(getComputedStyle(node).opacity) * Number(getComputedStyle(veil).opacity),
        shade: Number(getComputedStyle(backdrop).opacity),
        closing: node.getAttribute("data-state") === "closed",
      });
    });
    observer.observe(veil, {
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "data-state"],
    });
    return frames;
  });
}

test("點背景或下滑時面板保持清晰，退到底才卸載，短拉能取消", async ({ page }) => {
  await page.goto("/ponds");
  for (const method of ["outside", "drag"]) {
    const sheet = await openSheet(page);
    if (method === "drag") {
      await swipe(sheet, 22);
      await expect(sheet).toHaveCSS("transform", "none");
      await expect(sheet).toHaveAttribute("data-state", "open");
    }
    const trace = await track(sheet);
    if (method === "drag") await swipe(sheet, 138);
    else await page.touchscreen.tap(164, 8);
    await expect(sheet).toHaveCount(0);
    const samples = await trace.jsonValue();
    await trace.dispose();
    const closing = samples.filter((f) => f.closing);
    expect(closing.length).toBeGreaterThan(1);
    expect(closing.at(-1)!.position).toBeGreaterThan(0.94);
    expect(closing.at(-1)!.shade).toBeLessThan(0.08);
    expect(closing.every((f) => f.opacity === 1)).toBe(true);
    for (let i = 1; i < closing.length; i++) {
      expect(closing[i].position).toBeGreaterThanOrEqual(closing[i - 1].position - 0.015);
    }
    if (method === "drag") expect(closing[0].position).toBeGreaterThan(0.12);
    await expect(page.locator(".peek-expand")).toBeVisible();
  }
});

test("減少動態時原地淡出，關閉後能繼續操作", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/ponds");
  const sheet = await openSheet(page);
  await expect(sheet).toHaveCSS("opacity", "1");
  const trace = await track(sheet);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  const samples = await trace.jsonValue();
  await trace.dispose();
  expect(samples.every((f) => Math.abs(f.position) < 0.01)).toBe(true);
  await page.locator(".quick-entry").tap();
  await expect(page.getByRole("dialog", { name: /登記作業/ })).toBeVisible();
});

test("開立紙單的日期與表單同寬，原生日期框額外佔用內距仍不超出", async ({ page }) => {
  await page.goto("/paper");
  const date = page.getByLabel("作業日期");
  await pickDate(date, "2026-12-20");
  await expect(date).toHaveAttribute("data-value", "2026-12-20");
  for (const width of [393, 320, 430, 844]) {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 852 });
    for (const box of ["border-box", "content-box"]) {
      const diff = await date.evaluate((input, model) => {
        input.style.setProperty("box-sizing", model, "important");
        const { left, right } = input.getBoundingClientRect();
        const expected = document.querySelector(".issue-type")!.getBoundingClientRect();
        return Math.max(
          Math.abs(left - expected.left),
          Math.abs(right - expected.right),
          document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
      }, box);
      expect(diff).toBeLessThan(1);
    }
  }
});

test("觸碰數值展開池況，下拉時池號回到原列，登記仍可獨立操作", async ({ page }) => {
  await page.goto("/ponds");
  const source = page.locator(".pond-peek");
  const label = source.locator("[data-dialog-label]");
  const metric = source.locator(".peek-data");
  await expect(label).toBeVisible();
  const start = await source.boundingBox();
  const code = await label.textContent();
  const first = await label.boundingBox();
  const tap = await metric.boundingBox();
  await page.touchscreen.tap(tap!.x + 30, tap!.y + 10);
  const panel = page.locator(".dialog[data-expanding]");
  await expect(panel).toHaveCSS("transform", "none");
  await expect(panel.locator(".dialog-key")).toHaveText(code!);
  await expect(label).toHaveCSS("visibility", "hidden");
  for (const [target, pseudo] of [
    [source.locator(".peek-expand"), "::before"],
    [panel.locator(".sheet-grip"), "::after"],
  ] as const) {
    expect(await target.evaluate((node, p) => getComputedStyle(node, p).content, pseudo)).toBe(
      "none",
    );
  }
  const open = await panel.boundingBox();
  await page.mouse.move(160, open!.y + 23);
  await page.mouse.down();
  await page.mouse.move(160, (start!.y + open!.y) / 2 + 23, { steps: 6 });
  await expect
    .poll(async () => Math.round((await panel.boundingBox())!.y))
    .toBeCloseTo(Math.round((start!.y + open!.y) / 2), -1);
  await page.mouse.move(160, start!.y + 24, { steps: 6 });
  await expect
    .poll(async () => Math.abs((await panel.boundingBox())!.y - start!.y))
    .toBeLessThan(2);
  const last = await panel.locator(".dialog-key").boundingBox();
  expect(Math.abs(first!.x - last!.x)).toBeLessThan(2);
  expect(Math.abs(first!.y + first!.height / 2 - last!.y - last!.height / 2)).toBeLessThan(2);
  await page.mouse.up();
  await expect(panel).toHaveCount(0);
  await expect(label).toBeVisible();
  await page.locator(".quick-entry").tap();
  await expect(page.getByRole("dialog", { name: /登記作業/ })).toBeVisible();
});
