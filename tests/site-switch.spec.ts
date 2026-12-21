import { expect, test, type Page } from "@playwright/test";

function controls(page: Page) {
  return {
    trigger: page.locator(".site-switch"),
    toggle: page.locator(".rail-toggle"),
    menu: page.locator(".picker-surface").filter({ has: page.locator(".site-choice") }),
    list: page.getByRole("listbox", { name: "切換場域" }),
  };
}

test("收合側欄的選單保留項目間距，移出高亮後可原路關閉", async ({ page }) => {
  await page.goto("/families");
  const { trigger, menu, list } = controls(page);
  await trigger.hover();
  await expect(trigger.locator(".site-name")).toHaveCSS("opacity", "1");
  await expect(trigger.locator(".site-badge")).toHaveCSS("scale", "none");
  for (const cancel of ["Escape", "outside", "current"]) {
    await trigger.click();
    await expect(list).toBeFocused();
    await expect(menu).toHaveCSS("transform", "none");
    const selected = list.getByRole("option", { selected: true });
    const other = list.getByRole("option", { selected: false });
    await expect(selected).toHaveAccessibleName("安南試驗場");
    const a = (await selected.boundingBox())!;
    const b = (await other.boundingBox())!;
    const gap = b.y - a.y - a.height;
    expect(gap).toBeGreaterThanOrEqual(7);
    expect(Math.min(a.height, b.height)).toBeGreaterThanOrEqual(44);
    const idle = await other.evaluate((el) => getComputedStyle(el).backgroundColor);
    await other.hover();
    await expect(other).not.toHaveCSS("background-color", idle);
    await page.mouse.move(b.x + 22, b.y - gap / 2);
    await expect(other).toHaveCSS("background-color", idle);

    // Capture the closing frame even on slower CI hosts. An instant unmount
    // leaves no exit animation for the focused list to play.
    const exit = await menu.evaluateHandle((el) => {
      const result = { closed: false };
      el.addEventListener("animationstart", (event) => {
        if (event.target === el && el.getAttribute("data-state") === "closed")
          result.closed = el.hasAttribute("inert");
      });
      return result;
    });
    if (cancel === "Escape") await page.keyboard.press("Escape");
    else if (cancel === "outside") await page.mouse.click(520, 280);
    else await selected.click();
    await expect(menu).toHaveCount(0);
    expect((await exit.jsonValue()).closed).toBe(true);
    await exit.dispose();
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("data-value", "annan");
    await expect(trigger.locator(".site-name")).toBeHidden();
  }
});

test("快速重開場域選單重設游標，關閉後 Tab 可前進", async ({ page }) => {
  await page.goto("/journal");
  const { trigger, toggle, list, menu } = controls(page);
  await trigger.press("ArrowDown");
  await expect(list).toBeFocused();
  await page.keyboard.press("End");
  await expect(list.locator("[data-current]")).toHaveAttribute("data-value", "hualien");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Enter");
  await expect(menu).toHaveCount(1);
  await expect(list).toBeFocused();
  await expect(list.locator("[data-current]")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Tab");
  await expect(menu.getByRole("group", { name: "切換工作區" }).locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  await expect(toggle).toBeFocused();
  await expect(menu).toHaveCount(0);
  await page.keyboard.press("Shift+Tab");
  await expect(trigger).toBeFocused();
  await expect(trigger.locator(".site-name")).toHaveCSS("opacity", "1");
});

for (const expanded of [false, true]) {
  test((expanded ? "展開" : "收合") + "側欄切場不換頁、不改變側欄偏好", async ({ page }) => {
    await page.setViewportSize({ width: 961, height: 458 });
    await page.goto("/families");
    const { trigger, toggle, list, menu } = controls(page);
    if (expanded) await toggle.click();
    for (const next of ["hualien", "annan"]) {
      await trigger.click();
      const option = list.getByRole("option", { selected: false });
      await expect(option).toHaveAttribute("data-value", next);
      await expect(menu).toBeInViewport({ ratio: 1 });
      await expect(menu).toHaveCSS("transform", "none");
      const rail = (await page.locator(".rail").boundingBox())!;
      expect((await menu.boundingBox())!.x).toBeGreaterThan(rail.x + rail.width);
      await option.click();
      await expect(trigger).toHaveAttribute("data-value", next);
      await expect(menu).toHaveCount(0);
      await expect(trigger).toBeFocused();
      await expect(toggle).toHaveAttribute("aria-expanded", String(expanded));
      await expect(page).toHaveURL("/families");
    }
  });
}

test("浮動側欄不擋住場域按鈕，減少動態時可立即收回", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dashboard");
  const { trigger, menu, list } = controls(page);
  await trigger.press("ArrowDown");
  await expect(list).toBeFocused();
  await expect(menu).toHaveCSS("animation-name", "none");
  const rail = (await page.locator(".rail").boundingBox())!;
  expect((await menu.boundingBox())!.x).toBeGreaterThan(rail.x + rail.width);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("場域選單切換作業與分析，清單固定側欄並沿用場別", async ({ page }) => {
  await page.goto("/work");
  const { trigger, menu } = controls(page);
  await trigger.click();
  await menu.getByRole("option", { name: "花蓮場" }).click();
  await expect(trigger).toHaveAttribute("data-value", "hualien");
  await trigger.click();
  await menu.getByRole("button", { name: "分析" }).click();
  await expect(page).toHaveURL("/dashboard");
  const rail = page.locator(".masthead");
  await page.getByRole("button", { name: "清單", exact: true }).click();
  await expect(rail).toHaveAttribute("data-layout", "list");
  await expect(page.locator(".rail")).toHaveCSS("border-radius", "0px");
  await page.getByRole("button", { name: "平面", exact: true }).click();
  await expect(rail).toHaveAttribute("data-layout", "canvas");
  await trigger.click();
  await menu.getByRole("button", { name: "作業" }).click();
  await expect(page).toHaveURL("/work");
  await expect(trigger).toHaveAttribute("data-value", "hualien");
});
