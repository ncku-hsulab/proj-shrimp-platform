import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("池位牆板以今日在池資料製作，預設兩池共用一頁、單張可選 A4 或 A5", async ({ page }) => {
  await page.goto("/p/hualien/12C-1");
  await button(page, "池位連結與 QR Code").click();
  await button(page, "池位牆板").click();
  const sheet = page.locator(".pond-wall-preview");
  await expect(sheet).toContainText("12C-1");
  await expect(sheet).toContainText("示範資料");
  await expect(sheet).toContainText("A17");
  await expect(sheet).toContainText("g／尾");
  await expect(sheet.locator("svg svg")).toHaveCount(2);
  await expect(sheet).toContainText("首次入池");
  const download = page.waitForEvent("download");
  await button(page, "下載 SVG").click();
  const svg = await readFile(await (await download).path(), "utf8");
  expect(svg).toContain("12C-1");
  expect(svg).toContain("297mm");
  expect(svg).toContain("<path");
  for (const [name, dims] of [
    ["A4 雙拼", [210, 297]],
    ["A5 單張", [210, 148]],
    ["A4 單張", [297, 210]],
  ] as const) {
    await button(page, name).click();
    await expect(sheet.locator("svg svg")).toHaveCount(name === "A4 雙拼" ? 2 : 1);
    const pdf = await page.pdf({ preferCSSPageSize: true });
    const boxes = [...pdf.toString("latin1").matchAll(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/g)];
    expect(boxes).toHaveLength(1);
    expect(boxes[0].slice(1).map((n) => Math.round((Number(n) * 25.4) / 72))).toEqual(dims);
  }
});

test("池期報表的匯出選單能叫出列印，關閉牆板還原報表", async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => {
      document.body.dataset.printed = "yes";
    };
  });
  await page.goto("/reports");
  await button(page, "匯出").click();
  await button(page, "池位牆板").click();
  await expect(page.locator(".pond-wall-preview")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".pond-wall-print")).toHaveCount(0);
  await button(page, "匯出").click();
  await button(page, "列印").click();
  await expect(page.locator("body")).toHaveAttribute("data-printed", "yes");
});
