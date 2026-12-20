import { expect, test, type Page } from "@playwright/test";
import type { Logbook, WorkItem } from "../apps/dashboard/src/api/types";

// Keep these layouts independent of work orders created by earlier tests.
async function openBook(page: Page, rows: number) {
  await page.route("**/api/v1/logbook/annan**", async (route) => {
    const month = new URL(route.request().url()).searchParams.get("month")!;
    const at = month + "-01T00:00:00+08:00";
    const kinds = ["incident", "handover", "preparation", "cleaning", "algae"] as const;
    const items = Array.from({ length: rows }, (_, i): WorkItem => {
      const id = crypto.randomUUID();
      const kind = kinds[i % kinds.length];
      const done = kind === "cleaning" || kind === "algae";
      const detail = "請核對原始紙單";
      return {
        start: {
          site: "annan",
          at,
          id,
          detail,
          kind,
          done,
          title: "輪班 " + i,
          ...(kind === "preparation" && { lot: "L-" + i, unit: "份" }),
          ...(kind === "algae" && { output: { tube: 2 } }),
        },
        status: done ? "done" : "open",
        stock: 0,
        version: 1,
        updated: at,
        steps: [{ action: "start", at, recorded: at, id, detail, actor: "日班" }],
      };
    });
    await route.fulfill({ json: { site: "annan", month, items } satisfies Logbook });
  });
  await page.goto("/logbook");
  await expect(page.locator("button.work-row")).toHaveCount(rows);
  await page.evaluate(() => document.fonts.ready);
}

test("場務五筆工作可完整顯示，切換檢視不製造額外捲軸", async ({ page }) => {
  await openBook(page, 5);
  const views = page.getByRole("group", { name: "場務檢視" }).getByRole("button");
  await expect(views).toHaveCount(5);
  for (const viewport of [
    { width: 1352, height: 698 },
    { width: 961, height: 540 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(page.locator("button.work-row").last()).toBeInViewport({ ratio: 1 });
    for (const view of await views.all()) {
      await view.click();
      await expect(view).toHaveAttribute("aria-pressed", "true");
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(
        viewport.height + 1,
      );
    }
    await views.first().click();
    const row = page.locator("button.work-row").first();
    const top = await row.evaluate((el) => el.getBoundingClientRect().top);
    const toggle = page.getByRole("button", { name: "篩選", exact: true });
    const category = page.getByRole("combobox", { name: "工作類別" });
    await expect(category).toBeHidden();
    await toggle.click();
    await expect(category).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("combobox", { name: "清單排序" })).toBeInViewport({ ratio: 1 });
    expect(await row.evaluate((el) => el.getBoundingClientRect().top)).toBe(top);
    await category.press("Escape");
    await expect(toggle).toBeFocused();
    await expect(category).toBeHidden();
  }
});

for (const [width, height] of [
  [961, 540],
  [390, 844],
  [320, 568],
]) {
  test("長場務清單只捲動頁面，搜尋與鍵盤焦點保持可見 · " + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openBook(page, 50);
    const search = page.getByRole("searchbox", { name: "搜尋工作單" });
    const rows = page.locator("button.work-row");
    const nested = await page
      .locator(".work-space, .work-space *")
      .evaluateAll((nodes) =>
        nodes
          .filter(
            (el) =>
              /auto|scroll/.test(getComputedStyle(el).overflowY) &&
              el.scrollHeight > el.clientHeight + 1,
          )
          .map((el) => el.className),
      );
    expect(nested).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.evaluate(() => window.scrollTo(0, 850));
    await expect(search).toBeInViewport({ ratio: 1 });
    if (width > 960) {
      await expect(page.locator(".work-page-bar h1")).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".work-labels")).toBeInViewport({ ratio: 1 });
    } else {
      const toggle = page.locator(".work-expand");
      await toggle.click();
      const month = page.getByRole("button", { name: /作業月份/ });
      await expect(month).toBeInViewport({ ratio: 1 });
      await month.press("Escape");
      await expect(toggle).toBeFocused();
      await expect(month).toBeHidden();
    }

    // Enter before the deferred list settles must target the new first match.
    await search.fill("輪班 2");
    await search.press("Enter");
    await expect(rows).toHaveCount(11);
    await expect(rows.first()).toContainText("輪班 20");
    await expect(rows.first()).toBeFocused();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const matches = page.locator(".work-matches");
    await expect(matches).toContainText("符合 11 筆");
    await expect
      .poll(() =>
        matches.evaluate((el) => {
          const tool = document.querySelector(".work-tools")!.getBoundingClientRect();
          return el.getBoundingClientRect().top >= tool.bottom - 1;
        }),
      )
      .toBe(true);
    await rows.first().press("End");
    await expect(rows.last()).toBeFocused();
    await expect(rows.last()).toBeInViewport({ ratio: 1 });
    if (width <= 650) {
      const bottom = await rows.last().evaluate((el) => el.getBoundingClientRect().bottom);
      const create = page.locator(".work-actions .page-create");
      await expect(create).toBeVisible();
      expect(await create.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(
        bottom,
      );
    }
  });
}
