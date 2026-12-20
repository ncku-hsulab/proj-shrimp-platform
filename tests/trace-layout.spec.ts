import { expect, test, type Page } from "@playwright/test";
import type { Board } from "../apps/dashboard/src/api/types";

async function scrollRoster(page: Page) {
  await page.locator(".family-row,.brood-person,.brood-picker").first().waitFor();
  await page.evaluate(() =>
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }),
  );
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(8);
  expect(
    await page.locator("#content").evaluate((main) => ({
      wide: document.documentElement.scrollWidth > innerWidth + 1,
      nested: [...main.querySelectorAll("*")]
        .filter(
          (el) =>
            el.scrollHeight > el.clientHeight + 1 &&
            ["scroll", "auto"].includes(getComputedStyle(el).overflowY),
        )
        .map((el) => el.className),
    })),
  ).toEqual({ wide: false, nested: [] });
}

for (const [path, title] of [
  ["/families", "家系與批次"],
  ["/breeding", "種蝦與繁殖"],
  ["/tags", "種蝦與繁殖"],
] as const) {
  test(path + " 桌機捲動縮小原標題，保持工具和名冊可操作", async ({ page }) => {
    await page.setViewportSize({ width: 961, height: 560 });
    await page.goto(path);
    const heading = page.getByRole("heading", { name: title, level: 1 });
    const height = await heading.evaluate((el) => el.getBoundingClientRect().height);
    await scrollRoster(page);
    await expect(heading).toBeInViewport({ ratio: 1 });
    await expect
      .poll(() => heading.evaluate((el) => el.getBoundingClientRect().height))
      .toBeLessThan(height * 0.9);
    await expect(page.locator(".roster-heading")).toHaveClass(/sticky-edge/);
    if (path === "/families") {
      await expect(page.locator(".family-tools")).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".family-columns")).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".family-row").last()).toBeInViewport({ ratio: 1 });
    } else {
      await expect(page.locator(".brood-roster")).toBeInViewport({ ratio: 1 });
      const header = await page.locator(".roster-heading").boundingBox();
      const bar = await page.locator(".brood-searchbar").boundingBox();
      expect(bar!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
      await expect(page.getByRole("button", { name: "上眼標" })).toHaveCount(
        path === "/breeding" ? 1 : 0,
      );
    }
  });
}

test("家系名冊只加總本場在池群體，保留批次編輯入口", async ({ page }) => {
  const board: Board = await (await page.request.get("/api/v1/board")).json();
  const batch = board.batches.find((b) => b.name === "A017_示範01")!;
  const local = board.ponds.filter(
    (p) => p.site === "annan" && p.holdings.some((h) => h.batchId === batch.id && h.count > 0),
  );
  const count = local
    .flatMap((p) => p.holdings)
    .filter((h) => h.batchId === batch.id)
    .reduce((total, group) => total + group.count, 0);
  await page.goto("/families");
  const input = page.getByRole("searchbox", { name: "批次、眼標、基因或池號" });
  await input.fill(batch.name);
  const row = page.locator(".family-row");
  await expect(row.locator(".family-total")).toContainText(count.toLocaleString("zh-TW") + " 尾");
  await expect(row.locator(".family-ponds")).toHaveAttribute(
    "title",
    local.map((p) => p.code).join("、"),
  );
  for (const ime of [{ isComposing: true }, { keyCode: 229 }]) {
    await input.dispatchEvent("keydown", { key: "Enter", ...ime });
    await expect(input).toBeFocused();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await input.press("Enter");
  const editor = page.getByRole("dialog", { name: batch.name });
  await expect(editor.locator('input[name="genes"]')).toBeEditable();
  await expect(editor.getByRole("button", { name: "儲存異動" })).toBeDisabled();
  await editor.getByRole("button", { name: "取消" }).click();
  await expect(editor).toHaveCount(0);
});

test.describe("手機名冊", () => {
  test.use({ viewport: { width: 320, height: 608 }, isMobile: true, hasTouch: true });
  test("頁名交給場域列，篩選和眼標選擇留在下方", async ({ page }) => {
    for (const path of ["/families", "/breeding", "/tags"]) {
      await page.goto(path);
      await scrollRoster(page);
      const title = page.locator(".roster-heading h1");
      await expect(title).not.toBeInViewport();
      await expect(page.locator(".masthead .scroll-title")).toHaveText(await title.innerText());
      const toolbar = page.locator(path === "/families" ? ".family-tools" : ".brood-picker");
      await expect(toolbar).toBeInViewport({ ratio: 1 });
      const bottom = await page
        .locator(".masthead")
        .evaluate((el) => el.getBoundingClientRect().bottom);
      expect((await toolbar.boundingBox())!.y).toBeGreaterThanOrEqual(bottom - 1);
    }
  });
});
