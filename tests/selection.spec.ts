import { expect, test, type Locator, type Page } from "@playwright/test";
import { visit } from "./location";

async function drag(page: Page, source: Locator, dx: number, dy = 0) {
  const box = (await source.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

async function horizontal(control: Locator) {
  const { x, width } = (await control.boundingBox())!;
  return { x, width };
}

async function openTask(page: Page, kind: string) {
  await page.goto("/tasks/grow/" + kind);
  await page
    .locator(".assignment-list")
    .getByRole("button", { name: /^NR2-3 / })
    .tap();
  await expect(page.locator(".dialog")).toHaveCSS("transform", "none");
  await page.evaluate(() => document.fonts.ready);
}

async function expectAligned(group: Locator) {
  await expect
    .poll(() =>
      group.evaluate((el) => {
        const current = el.querySelector('button[aria-pressed="true"]')?.getBoundingClientRect();
        const mark = el.querySelector(".segment-thumb")?.getBoundingClientRect();
        return current && mark
          ? Math.abs(current.x - mark.x) + Math.abs(current.width - mark.width)
          : Infinity;
      }),
    )
    .toBeLessThan(1);
}

test.describe("手機選項", () => {
  test.use({ viewport: { width: 320, height: 690 }, isMobile: true, hasTouch: true });
  test("長短選項切換保留字面位置，可拖動、鍵選與中止", async ({ page }) => {
    await openTask(page, "sample");
    const group = page.getByRole("group", { name: "樣本性別" });
    const first = group.getByRole("button").first();
    const last = group.getByRole("button").last();
    const initial = await horizontal(first);
    await last.tap();
    await expect(last).toHaveAttribute("aria-pressed", "true");
    await expectAligned(group);
    expect(await horizontal(first)).toEqual(initial);
    await last.press("Home");
    await expect(first).toBeFocused();
    await first.press("ArrowRight");
    await expect(group.getByRole("button", { name: "公" })).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Home");
    await expect(first).toHaveAttribute("aria-pressed", "true");
    await drag(page, first, 145);
    await expect(last).toHaveAttribute("aria-pressed", "true");
    await expectAligned(group);
    const session = await page.context().newCDPSession(page);
    const box = (await last.boundingBox())!;
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x - 150, y }],
    });
    await session.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    await session.detach();
    await expect(last).toHaveAttribute("aria-pressed", "true");
    await expectAligned(group);
  });

  test("跨夜可拖動或按空白鍵，停餌獨立確認，標示日期不推開開關", async ({ page }) => {
    await openTask(page, "feed");
    const toggle = page.getByRole("checkbox", { name: /跨夜投餵/ });
    const pause = page.getByRole("checkbox", { name: "確認此餐停餌" });
    const track = page.locator(".shift-toggle .squish-track");
    const start = await horizontal(track);
    await drag(page, toggle, 0, -45);
    await expect(toggle).not.toBeChecked();
    await drag(page, toggle, 22);
    await expect(toggle).toBeChecked();
    await expect(page.locator(".shift-toggle")).toContainText("計入");
    expect(await horizontal(track)).toEqual(start);
    await drag(page, toggle, -6);
    await expect(toggle).toBeChecked();
    await toggle.press("Space");
    await expect(toggle).not.toBeChecked();
    await pause.tap();
    await expect(pause).toBeChecked();
    await expect(toggle).not.toBeChecked();
    // Chromium releases the tap's :active state after click. If that release
    // falls between Space down and up, even a native checkbox loses the click.
    await expect.poll(() => pause.evaluate((el) => el.matches(":active"))).toBe(false);
    await pause.press("Space");
    await expect(pause).not.toBeChecked();
  });

  test("花蓮切換巡池項目後保留草稿數，選項位置不因草稿改變", async ({ page }) => {
    await page.goto("/");
    await visit(page, "/ponds", "花蓮場");
    await page
      .locator(".pond-peek")
      .getByRole("button", { name: /登記 · 快速新增/ })
      .tap();
    await page.getByRole("button", { name: "批次巡池", exact: true }).tap();
    const group = page.getByRole("group", { name: "巡池項目" });
    const water = group.getByRole("button", { name: "水質" });
    const feed = group.getByRole("button", { name: /每日投餵/ });
    await feed.tap();
    const offered = page.getByLabel("12A-1 實投量", { exact: true });
    await offered.fill("0");
    const size = await horizontal(feed);
    await water.tap();
    await expect(feed).toContainText("草稿 1");
    expect(await horizontal(feed)).toEqual(size);
    await water.press("ArrowRight");
    await expect(feed).toBeFocused();
    await expect(offered).toHaveValue("0");
    await expectAligned(group);
  });
});

test("跨場交接使用膠囊，減少動態時直接對齊選取項", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/transfers");
  const group = page.getByRole("group", { name: "交接單狀態" });
  await group.getByRole("button").last().click();
  await expect(group).toHaveAttribute("data-indicator", "capsule");
  const tab = await group.locator('button[aria-pressed="true"]').boundingBox();
  const thumb = await group.locator(".segment-thumb").boundingBox();
  expect(thumb?.height).toBe(tab?.height);
  expect(thumb?.y).toBe(tab?.y);
  await expectAligned(group);
  expect(await group.locator(".segment-thumb").evaluate((el) => el.getAnimations().length)).toBe(0);
  await expect(group.locator('button[aria-pressed="true"]')).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );
});

test("回看切換立體與平面時，鍵盤焦點跟隨模式", async ({ page }) => {
  await page.goto("/history");
  const group = page.getByRole("group", { name: "回看檢視" });
  const flat = group.getByRole("button", { name: "平面" });
  const map = group.getByRole("button", { name: "立體" });
  await map.press("ArrowRight");
  await expect(flat).toBeFocused();
  await expect(flat).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(map).toBeFocused();
  await expect(map).toHaveAttribute("aria-pressed", "true");
});
