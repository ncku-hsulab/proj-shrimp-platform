import { expect, test, type Page } from "@playwright/test";
import type { WorkStart } from "../apps/dashboard/src/api/types";
import { choose } from "./controls";

// Verify the exact draft sent to the API without issuing a duplicate work order.
async function submitDraft(page: Page): Promise<WorkStart> {
  const path = "**/api/v1/work";
  await page.route(path, (route) =>
    route.fulfill({ status: 422, json: { detail: "測試保留草稿" } }),
  );
  const submitted = page.waitForRequest(path);
  await page.getByRole("button", { name: "登記場務", exact: true }).click();
  return (await submitted).postDataJSON();
}

test.describe("場務輸入", () => {
  test.use({ viewport: { width: 320, height: 680 }, hasTouch: true, isMobile: true });

  test("藻房選評等，保留零值、小數、原單位與未測的差異", async ({ page }) => {
    await page.goto("/logbook");
    await page.getByText("藻房月計", { exact: true }).click();
    await page.getByRole("button", { name: "新增場務", exact: true }).tap();
    const dlg = page.getByRole("dialog");
    await dlg.getByLabel("主旨").fill("早班");
    await dlg.getByLabel("工作內容").fill("藻房觀測");
    await dlg.getByLabel("Tube").fill("0");
    await dlg.getByLabel("Tube").press("Enter");
    await expect(dlg.getByLabel("Flask")).toBeFocused();
    const litres = dlg.getByLabel("取用量 L");
    await litres.tap();
    await page.keyboard.type("0.005");
    await litres.press("ArrowUp");
    await expect(litres).toHaveValue("0.105");
    await litres.press("Enter");
    const density = dlg.getByLabel("平均藻密度與原單位");
    await expect(density).toBeFocused();
    await density.fill("23 萬/mL");
    const grade = dlg.getByRole("group", { name: "葉綠素飽滿度" });
    await grade.getByRole("button", { name: "A 優" }).tap();
    await grade.getByRole("button", { name: "A 優" }).press("ArrowRight");
    await expect(grade.getByRole("button", { name: "B 普通" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(dlg.getByRole("checkbox", { name: /已完成/ })).toBeChecked();
    expect(
      await dlg.locator(".dialog-body").evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBeTruthy();
    const draft = await submitDraft(page);
    expect(draft.output).toEqual({ tube: 0, usedL: 0.105, density: "23 萬/mL", grade: "B" });
  });

  test("備餌選單位、連結池期，完成後收起交辦期限", async ({ page }) => {
    await page.goto("/logbook");
    await page.getByRole("button", { name: "新增場務", exact: true }).tap();
    const dlg = page.getByRole("dialog");
    await choose(dlg.getByRole("combobox", { name: "類別" }), "preparation");
    await dlg.getByLabel("主旨").fill("備餌交班");
    await dlg.getByLabel("工作內容").fill("待下班核對");
    await dlg.getByLabel("備餌批號").fill("L-01");
    await dlg.getByRole("group", { name: "庫存單位" }).getByRole("button", { name: "包" }).tap();
    const location = dlg.getByRole("button", { name: /池位與設備/ });
    await location.tap();
    await choose(dlg.getByRole("combobox", { name: "關聯池位" }), "NR2-3");
    await dlg.getByRole("checkbox", { name: /連結此池/ }).tap();
    await location.tap();
    await expect(location).toContainText("已連結池期");
    const due = dlg.getByRole("button", { name: /交辦期限/ });
    await expect(due).toBeVisible();
    await dlg.getByRole("checkbox", { name: /已完成/ }).tap();
    await expect(due).toHaveCount(0);
    const draft = await submitDraft(page);
    expect(draft).toMatchObject({
      kind: "preparation",
      done: true,
      pond: "NR2-3",
      unit: "包",
      lot: "L-01",
    });
    expect(draft.cycleId).toBeTruthy();
    expect(draft.due).toBeUndefined();
    expect(draft.output).toBeUndefined();
  });
});
