import { expect, test, type Locator, type Page } from "@playwright/test";

test.use({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });

async function openSheet(page: Page) {
  await page.locator(".peek-expand").tap();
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
  await page.goto("/");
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
  await page.goto("/");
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
  const date = page.getByLabel("作業日期", { exact: true });
  await date.fill("2026-12-20");
  await expect(date).toHaveValue("2026-12-20");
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
