import { expect, type Locator, type Page } from "@playwright/test";

const panel = (page: Page) => page.locator(".picker-surface");
export async function choose(trigger: Locator, option: string | { label: string }) {
  const surface = panel(trigger.page());
  await trigger.click();
  const item =
    typeof option === "string"
      ? surface.locator('[role="option"][data-value="' + option + '"]')
      : surface.getByRole("option", { name: option.label, exact: true });
  await item.click();
  await expect(surface).toHaveCount(0);
}

export async function pickDate(trigger: Locator, date: string) {
  const surface = panel(trigger.page());
  await trigger.click();
  await surface.getByRole("button", { name: "鍵盤輸入" }).click();
  await surface.getByRole("textbox").fill(date);
  await surface.getByRole("button", { name: "套用" }).click();
  await expect(surface).toHaveCount(0);
}

export async function setClock(page: Page, time: string) {
  const parts = time.split(":");
  for (const [i, digits] of parts.entries()) {
    const wheel = page.getByRole("spinbutton", { name: ["小時", "分鐘", "秒"][i], exact: true });
    await wheel.press(digits[0]);
    await wheel.press(digits[1]);
    await expect(wheel).toHaveAttribute("aria-valuenow", String(Number(digits)));
  }
}

export async function expectClock(page: Page, stamp: string) {
  const [day, time] = stamp.split("T");
  await expect(page.getByLabel("日期（台北）")).toHaveAttribute("data-value", day);
  for (const [i, digits] of time.split(":").entries()) {
    const wheel = page.getByRole("spinbutton", { name: ["小時", "分鐘", "秒"][i], exact: true });
    await expect(wheel).toHaveAttribute("aria-valuenow", String(Number(digits)));
  }
}
