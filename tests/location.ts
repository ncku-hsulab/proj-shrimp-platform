import { expect, type Page } from "@playwright/test";
export async function switchEast(page: Page) {
  const trigger = page.locator(".choose-site");
  await expect(trigger).toHaveAccessibleName("安南試驗場");
  await trigger.click();
  const sheet = page.getByRole("dialog", { name: "切換場域" });
  await sheet.getByRole("button", { name: /花蓮場/ }).click();
  await expect(sheet).toHaveCount(0);
  await expect(trigger).toHaveAccessibleName("花蓮場");
}
