import { expect, test, type Page, type Locator } from "@playwright/test";

import { choose } from "./controls";

const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

async function touch(
  control: Locator,
  from: [number, number],
  to: [number, number],
  cancel = false,
) {
  await expect(control).toBeInViewport();
  const box = (await control.boundingBox())!;
  const session = await control.page().context().newCDPSession(control.page());
  try {
    for (let i = 0; i <= 6; i++) {
      const part = i / 6;
      const x = box.x + box.width * (from[0] + part * (to[0] - from[0]));
      const y = box.y + box.height * (from[1] + part * (to[1] - from[1]));
      await session.send("Input.dispatchTouchEvent", {
        type: i === 0 ? "touchStart" : "touchMove",
        touchPoints: [{ x, y }],
      });
    }
    await session.send("Input.dispatchTouchEvent", {
      type: cancel ? "touchCancel" : "touchEnd",
      touchPoints: [],
    });
  } finally {
    await session.detach();
  }
}

test("從圖示進池誌，拖動換水刻度不遺失小數、零或草稿", async ({ page }) => {
  await page.goto("/records");
  await button(page, "新增紀錄").tap();
  const chooser = page.getByRole("dialog", { name: "選擇登記池位" });
  await chooser.getByRole("searchbox").fill("NR2-3");
  await chooser.getByRole("option", { name: /NR2-3/ }).tap();
  const modal = page.locator(".dialog");
  await expect(modal).toHaveCSS("transform", "none");
  const journal = page.locator('[data-step="journal"]');
  await journal.tap();
  const note = page.locator("textarea[name=text]");
  await note.fill("測試池記");
  await note.blur();
  const toggle = page.locator(".journal-sections .disclosure > button").first();
  await toggle.tap();
  const gauge = page.getByRole("slider", { name: "換水比例刻度" });
  const input = page.locator("input[name=waterChangePercent]");
  await expect(gauge).toHaveAttribute("aria-valuetext", "未填");
  await expect(gauge).toBeInViewport({ ratio: 0.99 });
  await expect(gauge).toHaveCSS("height", "120px");
  await input.fill("12.25");
  await button(page, "增加換水比例").tap();
  await expect(input).toHaveValue("13.25");
  await touch(gauge, [0.5, 0.85], [0.5, 0.27], true);
  await expect(input).toHaveValue("13.25");
  await touch(gauge, [0.5, 0.85], [0.5, 0.62]);
  await expect(gauge).toHaveAttribute("aria-valuenow", "38");
  await expect(input).toHaveValue("38");
  await gauge.press("Home");
  await expect(input).toHaveValue("0");
  await toggle.tap();
  await expect(toggle).toContainText("0%");
  await page.locator(".footer-back").tap();
  await expect(journal).toBeFocused();
  await expect(journal).toContainText("草稿");
  await journal.tap();
  await expect(note).toHaveValue("測試池記");
  await expect(input).toHaveValue("0");
  await button(page, "清除換水比例").tap();
  await expect(input).toHaveValue("");
});

test("整批核對後滑一半、取消、Esc 都不送出，滑到底只提交一次", async ({ page }) => {
  const bodies: unknown[] = [];
  await page.route("**/api/v1/rounds", async (route) => {
    bodies.push(route.request().postDataJSON());
    await route.fulfill({ status: 422, json: { message: "測試拒絕" } });
  });
  await page.goto("/tasks/grow/water");
  await button(page, "批次登記").tap();
  const modal = page.locator(".dialog");
  await modal.getByLabel("NR2-3 水溫", { exact: true }).fill("27.1");
  await modal.getByLabel("NR1-3 水溫", { exact: true }).fill("28.3");
  await button(page, "核對 2 池").tap();
  const submit = button(page, "確認送出");
  await expect(submit).toBeVisible();
  for (const c of await modal.getByRole("checkbox", { name: /另記一筆/ }).all()) await c.check();
  await expect(submit).toBeEnabled();
  await touch(submit, [0.1, 0.5], [0.56, 0.5]);
  await expect(submit).toBeEnabled();
  await touch(submit, [0.1, 0.5], [0.96, 0.5], true);
  await expect(submit).toBeEnabled();
  await submit.tap();
  await expect(button(page, "再按一次送出")).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(submit).toBeFocused();
  expect(bodies).toHaveLength(0);
  await touch(submit, [0.1, 0.5], [0.94, 0.5]);
  await expect(modal.getByRole("alert").first()).toBeVisible();
  await expect(submit).toBeEnabled();
  expect(bodies).toHaveLength(1);
  await expect(modal).toContainText("27.1");
  await expect(modal).toContainText("28.3");
});

test("分池按餘數分配，復原保持原目的與尾數，編輯後不覆蓋新值", async ({ page }) => {
  await page.goto("/records");
  await button(page, "新增紀錄").tap();
  const chooser = page.getByRole("dialog", { name: "選擇登記池位" });
  await chooser.getByRole("searchbox").fill("NR2-3");
  await chooser.getByRole("option", { name: /NR2-3/ }).tap();
  await button(page, "分缸與移出").tap();
  const row = page.locator(".target-row");
  const destination = (i: number) => row.nth(i).getByRole("combobox");
  const amount = (i: number) => row.nth(i).locator('input[type="number"]');
  await page.locator("input[name=count]").fill("350");
  await choose(destination(0), "NR1-3");
  await amount(0).fill("245");
  const summary = page.locator(".allocation-box .split").first();
  await expect(summary).toContainText("尚餘 105 尾");
  await button(page, "再分一池").tap();
  await choose(destination(1), "NR1-5");
  await button(page, "末池填入餘數").tap();
  await expect(summary).toContainText("已分配 350 尾");
  await button(page, "移除分配 1").tap();
  await expect(summary).toContainText("尚餘 245 尾");
  await button(page, "復原").tap();
  await expect(destination(0)).toHaveAttribute("data-value", "NR1-3");
  await expect(destination(1)).toHaveAttribute("data-value", "NR1-5");
  await expect(amount(0)).toHaveValue("245");
  await expect(amount(1)).toHaveValue("105");
  await button(page, "移除分配 2").tap();
  await amount(0).fill("351");
  await expect(summary).toContainText("超出 1 尾");
  await expect(button(page, "復原")).toHaveCount(0);
  await expect(amount(0)).toHaveValue("351");
});

test("回看時間軸下半部平移，上半部取消不查詢，選定時間才讀一次", async ({ page }) => {
  const reads: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/api/v1/history/")) reads.push(req.url());
  });
  await page.goto("/dashboard");
  const track = page.locator(".ruler-track input");
  const tick = page.locator(".ruler-ticks span").first();
  const initial = await tick.textContent();
  await touch(track, [0.25, 0.8], [0.75, 0.8]);
  await expect(tick).not.toHaveText(initial!);
  await touch(track, [0.75, 0.2], [0.4, 0.2], true);
  await expect(page.locator(".time-link")).toBeVisible();
  expect(reads).toHaveLength(0);
  await touch(track, [0.75, 0.2], [0.4, 0.2]);
  await expect(page.locator(".replay .field-canvas")).toHaveAttribute("aria-busy", "false");
  await expect(page.locator(".moment-button")).toBeVisible();
  expect(reads).toHaveLength(1);
});
