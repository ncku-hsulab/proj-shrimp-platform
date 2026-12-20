import { expect, test, type Page } from "@playwright/test";

// A final screenshot misses the first frame where a shared layout indicator
// can inherit the previous document's scroll offset inside a fixed header.
async function cross(page: Page, path: string, title: string, y: number) {
  const capture = await page.evaluateHandle((heading) => {
    const position = () =>
      document.querySelector(".masthead .nav-current")!.getBoundingClientRect();
    const start = position().top;
    const samples: { y: number; top: number; bottom: number }[] = [];
    let frame: number;
    function read() {
      const marker = position();
      if (marker.height && document.querySelector("#content h1")?.textContent?.trim() === heading)
        samples.push({ y: window.scrollY, top: marker.top, bottom: marker.bottom });
      frame = requestAnimationFrame(read);
    }
    read();
    return () => {
      cancelAnimationFrame(frame);
      const end = position();
      samples.push({ y: window.scrollY, top: end.top, bottom: end.bottom });
      return { start, end: end.top, frames: samples };
    };
  }, title);
  const destination = '.masthead a[href="' + path + '"]';
  await page.locator(destination).click();
  await expect(page.locator("#content h1")).toHaveText(title);
  await page.waitForFunction((selector) => {
    if (
      CSS.supports("selector(:active-view-transition)") &&
      document.documentElement.matches(":active-view-transition")
    )
      return false;
    const marker = document.querySelector(".masthead .nav-current")?.getBoundingClientRect();
    const link = document.querySelector(selector)?.getBoundingClientRect();
    return (
      marker &&
      link &&
      Math.abs(marker.top - link.top) < 2 &&
      Math.abs(marker.bottom - link.bottom) < 2
    );
  }, destination);
  const { start, end, frames } = await capture.evaluate((finish) => finish());
  await capture.dispose();
  const viewport = page.viewportSize()!.height;
  expect(
    // Allow a little easing overshoot, never a jump of a full menu item.
    frames.filter(
      (f) =>
        Math.abs(f.y - y) > 1 ||
        f.top < Math.max(0, Math.min(start, end) - 8) ||
        f.top > Math.max(start, end) + 8 ||
        f.bottom > viewport + 1,
    ),
    path,
  ).toEqual([]);
}

for (const [width, reducedMotion] of [
  [1100, "no-preference"],
  [1366, "no-preference"],
  [1366, "reduce"],
] as const) {
  const mode = reducedMotion === "reduce" ? "減少動態" : "一般動態";
  test(width + "px " + mode + " 月記來回切頁，內容先定位，選取標記不飛出視窗", async ({ page }) => {
    await page.setViewportSize({ width, height: 768 });
    await page.emulateMedia({ reducedMotion });
    await page.goto("/journal");
    await expect(page.locator(".journal-day").first()).toBeVisible();
    const y = await page.evaluate(async () => {
      await document.fonts.ready;
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      return scrollY;
    });
    expect(y).toBeGreaterThan(400);
    await cross(page, "/records", "作業紀錄", 0);
    await cross(page, "/journal", "月記", y);
    await cross(page, "/work", "作業流程", 0);
    await cross(page, "/journal", "月記", y);
  });
}
