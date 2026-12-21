import { test, expect, type Locator } from "@playwright/test";

const scroll = (pane: Locator, offset: number | "end") =>
  pane.evaluate((el, value) => {
    el.scrollTop = value === "end" ? el.scrollHeight : value;
  }, offset);

const position = (element: Locator) =>
  element.evaluate((el) => {
    const { top, bottom, left, right, height } = el.getBoundingClientRect();
    return { top, bottom, left, right, height, center: (top + bottom) / 2 };
  });

test("依池登記捲動時保留池號與標籤，開啟 QR 後仍在原處", async ({ page }) => {
  await page.setViewportSize({ width: 961, height: 540 });
  await page.goto("/ponds");
  const pane = page.locator(".desk-inspector .field-detail");
  const heading = pane.getByRole("heading", { level: 2 });
  const location = pane.locator(".inspector-id span");
  const qr = pane.getByRole("button", { name: "池位連結與 QR Code" });
  const list = page.locator(".desk-ponds");
  const lot = pane.getByRole("button", { name: /在池批次/ });
  const scrollTop = () => pane.evaluate((el) => el.scrollTop);
  const headingHeight = async () => (await position(heading)).height;

  await expect(heading).toHaveText("NR2-3");
  await page.evaluate(() => document.fonts.ready);
  await lot.click();
  await expect(pane.locator(".current-lot").first()).toBeVisible();
  const start = await position(heading);
  const row = await position(lot);
  expect((await position(location)).top).toBeGreaterThan(start.bottom);

  await scroll(pane, 18);
  await expect.poll(headingHeight).toBeCloseTo(start.height * 0.65, 1);
  const middle = await headingHeight();
  // The first row should move exactly as much as the scroller, even mid-collapse.
  expect(Math.abs((await position(lot)).top + (await scrollTop()) - row.top)).toBeLessThan(1);
  await scroll(pane, 92);
  await expect.poll(headingHeight).toBeCloseTo(middle, 1);
  const compact = await position(heading);
  const subtitle = await position(location);
  expect(compact.top).toBeGreaterThanOrEqual((await position(pane)).top);
  expect(Math.abs(compact.left - start.left)).toBeLessThan(1);
  expect(Math.abs(compact.center - subtitle.center)).toBeLessThan(2);
  expect(compact.right).toBeLessThan(subtitle.left);
  expect(subtitle.right).toBeLessThan((await position(qr)).left);
  await expect(pane.locator(".scroll-edge[data-start]")).toHaveCSS("opacity", "1");
  await qr.click();
  const label = page.getByRole("dialog", { name: /NR2-3 池位標籤/ });
  await expect(label).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(label).toHaveCount(0);
  expect(await scrollTop()).toBe(92);
  await scroll(pane, 0);
  await expect.poll(headingHeight).toBeCloseTo(start.height);
  await expect(pane.locator(".scroll-edge[data-start]")).toHaveCSS("opacity", "0");

  await scroll(pane, "end");
  await pane.getByRole("button", { name: /最近作業/ }).click();
  const last = pane.getByRole("button", { name: "全部作業紀錄" });
  await expect(last).toBeVisible();
  await expect
    .poll(() =>
      last.evaluate((el) => {
        const panel = el.closest("[data-expander]")!;
        return Math.abs(panel.scrollHeight - panel.clientHeight);
      }),
    )
    .toBeLessThanOrEqual(1);
  await scroll(pane, "end");
  await expect(last).toBeInViewport({ ratio: 1 });
  expect((await position(last)).bottom).toBeLessThanOrEqual((await position(pane)).bottom);
  await expect(heading).toBeInViewport({ ratio: 0.999 });
  await scroll(list, "end");
  await expect(list.locator(".scroll-edge[data-start]")).toHaveCSS("opacity", "1");
  await expect(list.getByRole("button").last()).toBeInViewport({ ratio: 1 });
  await expect(heading).toHaveText("NR2-3");
  await list.getByRole("button", { name: /^M1 / }).click();
  await expect(heading).toHaveText("M1");
  await expect.poll(scrollTop).toBe(0);
  await expect.poll(headingHeight).toBeCloseTo(start.height);
});
