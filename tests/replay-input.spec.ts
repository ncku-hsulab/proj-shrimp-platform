import { expect, test } from "@playwright/test";

test("平移後折返原點仍是平移，不切換快照或重設選池與縮放", async ({ page }) => {
  const reads: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/api/v1/history/")) reads.push(req.url());
  });
  await page.clock.setFixedTime(new Date("2026-11-03T01:00:00+08:00"));
  await page.goto("/dashboard");
  const pond = page.locator('[data-pond-code="M1"]');
  await pond.click();
  await page.getByRole("button", { name: "放大", exact: true }).click();
  const zoom = page.locator(".zone-locator span");
  await expect(zoom).toHaveText("150%");
  const track = page.locator(".ruler-track input");
  const box = (await track.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const tick = page.locator(".ruler-ticks span").first();
  const start = await tick.innerText();
  await page.clock.setFixedTime(new Date("2026-11-03T08:00:00+08:00"));
  await page.keyboard.down("Shift");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + box.width / 3, y, { steps: 4 });
  await expect(tick).not.toHaveText(start);
  await page.mouse.move(x, y, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await expect(tick).toHaveText(start);
  await expect(page.locator(".time-link")).toContainText("近七天");
  await track.press("PageUp");
  await expect(tick).not.toHaveText(start);
  await track.press("PageDown");
  await expect(tick).toHaveText(start);
  expect(reads).toEqual([]);
  await track.press("ArrowLeft");
  await track.press("Enter");
  await expect(page.locator(".at-time")).toBeVisible();
  expect(reads).toHaveLength(1);
  await expect(pond).toHaveAttribute("aria-pressed", "true");
  await expect(zoom).toHaveText("150%");
  await page.locator(".return-live").click();
  await expect(pond).toHaveAttribute("aria-pressed", "true");
  await expect(zoom).toHaveText("150%");
});

test("再次回看等待新日期時，不沿用上一次快照的時間和池況", async ({ page }) => {
  await page.goto("/dashboard");
  await page.locator(".time-link").click();
  await expect(page.locator(".at-time")).toBeVisible();
  const previous = await page.locator(".moment-button time").innerText();
  await page.locator(".return-live").click();
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/history/**", async (route) => {
    await hold;
    await route.continue();
  });
  const track = page.locator(".ruler-track input");
  await track.press("Home");
  await track.press("Enter");
  try {
    await expect(page.locator(".snapshot-status")).toBeVisible();
    await expect(page.locator(".moment-button time")).not.toHaveText(previous);
    await expect(page.locator(".at-time, .readings")).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.locator(".at-time")).toBeVisible();
});
