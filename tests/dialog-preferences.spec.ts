import { test, expect } from "@playwright/test";
import { openSettings } from "./location";

test("表單字級跨次開啟保留，搜尋與新增皆由共用視窗進場", async ({ page }) => {
  await page.goto("/records");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await openSettings(page);
  await button("較大").click();
  await button("略過").click();
  await page.reload();
  await page.evaluate(() => {
    const seen = new Set<string>();
    function frame() {
      const sheet = document.querySelector('[role="dialog"]:not([inert])');
      if (
        sheet &&
        Number(getComputedStyle(sheet).opacity) < 1 &&
        Number(getComputedStyle(sheet).opacity) > 0
      ) {
        seen.add(sheet.className);
        document.body.dataset.entered = Array.from(seen).join(",");
      }
      if (seen.size < 2) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  await button("新增紀錄").click();
  const chooser = page.getByRole("dialog", { name: "選擇登記池位" });
  await expect(page.locator("body")).toHaveAttribute("data-entered", /lookup-sheet/);
  await chooser.getByRole("searchbox").fill("NR2-3");
  await chooser.getByRole("option", { name: /NR2-3/ }).click();
  await expect(page.locator("body")).toHaveAttribute("data-entered", /dialog/);
  const editor = page.getByRole("dialog", { name: "新增紀錄" });
  await expect(editor.locator(".dialog-body")).toHaveCSS("zoom", "1.1");
  await editor.getByRole("button", { name: /表單字級/ }).click();
  await expect(editor.locator(".dialog-body")).toHaveCSS("zoom", "1.2");
  await page.keyboard.press("Escape");
  await openSettings(page);
  await expect(button("特大")).toHaveAttribute("aria-pressed", "true");
  await expect(button("略過")).toHaveAttribute("aria-pressed", "true");
});
