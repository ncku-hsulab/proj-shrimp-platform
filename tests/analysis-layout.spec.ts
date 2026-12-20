import { expect, test, type Page } from "@playwright/test";

async function singleScroll(page: Page) {
  expect(
    await page.locator(".analysis").evaluate((root) => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      nested: [...root.querySelectorAll("*")]
        .filter(
          (el) =>
            el.scrollHeight > el.clientHeight + 1 &&
            ["auto", "scroll"].includes(getComputedStyle(el).overflowY),
        )
        .map((el) => el.className),
    })),
  ).toEqual({ overflow: 0, nested: [] });
}

async function checkPinned(page: Page, selector: string) {
  await page.evaluate(() =>
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }),
  );
  await expect
    .poll(() =>
      page.evaluate((selector) => {
        const toolbar = document.querySelector(".analysis-toolbar")!;
        const bounds = toolbar.getBoundingClientRect();
        const column = document.querySelector(selector)!.getBoundingClientRect();
        return (
          scrollY > 0 &&
          Math.abs(bounds.top - parseFloat(getComputedStyle(toolbar).top)) < 1 &&
          Math.abs(bounds.bottom - column.top) < 1
        );
      }, selector),
    )
    .toBe(true);
  await expect(page.getByRole("heading", { name: "育成分析" })).toBeInViewport();
  await singleScroll(page);
}

for (const [site, width, mobile] of [
  ["annan", 1366, false],
  ["hualien", 320, true],
] as const) {
  test.describe(width + "px 育成分析", () => {
    test.use({ viewport: { width, height: 600 }, hasTouch: mobile, isMobile: mobile });
    test("捲到底仍可對照日期，巡池與試算都能查看指定池的趨勢", async ({ page }) => {
      await page.addInitScript((site) => sessionStorage.setItem("field.location", site), site);
      await page.goto("/analysis");
      const views = page.getByRole("group", { name: "分析檢視" });
      await expect(views).toHaveAttribute("data-indicator", "capsule");
      const last = page.locator("button.week-grid").last();
      const code = await last.locator("strong").innerText();
      await checkPinned(page, ".week-head");
      if (mobile) await last.tap();
      else await last.press("Enter");
      const pond = page.getByRole("combobox", { name: "育成池" });
      await expect(pond).toHaveAttribute("data-value", code);
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
      await singleScroll(page);

      const chart = page.getByRole("combobox", { name: "趨勢指標" });
      if (mobile) await chart.tap();
      else await chart.press("ArrowDown");
      const picker = page.getByRole("listbox", { name: "趨勢指標" });
      const water = picker.getByRole("option", { name: "水溫" });
      if (mobile) await water.tap();
      else await water.click();
      await expect(chart).toHaveAttribute("data-value", "temperature");
      await expect(picker).toHaveCount(0);

      if (mobile) await views.getByRole("button", { name: "進貨試算" }).tap();
      else await views.getByRole("button", { name: "池況趨勢" }).press("ArrowRight");
      const method = page.getByRole("button", { name: "試算依據" });
      await method.click();
      await expect(method).toHaveAttribute("aria-expanded", "true");
      await checkPinned(page, ".order-usage h2");
      const row = page.locator("button.analysis-detail").first();
      const next = await row.locator("b").innerText();
      await row.click();
      await expect(pond).toHaveAttribute("data-value", next);
      await expect(chart).toHaveAttribute("data-value", "temperature");
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
      await singleScroll(page);
    });
  });
}
