import { expect, test } from "@playwright/test";

test("注音開著也能填數字，雜字不會清掉原值，空白時不顯示拖曳游標", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "以 Chromium 協定模擬輸入法");
  await page.goto("/tasks/grow/sample");
  await page.locator(".pond-assignment, .assignment-group button").first().click();
  const total = page.getByRole("spinbutton", { name: /樣本總重/ });
  await expect(total).toHaveCSS("cursor", "text");
  await total.click();
  const ime = await page.context().newCDPSession(page);
  const press = (code: string) =>
    ime.send("Input.dispatchKeyEvent", {
      type: "rawKeyDown",
      code,
      key: "Process",
      windowsVirtualKeyCode: 229,
    });
  await press("Digit1");
  await ime.send("Input.imeSetComposition", { text: "ㄅ", selectionStart: 1, selectionEnd: 1 });
  await press("Digit2");
  await ime.send("Input.imeSetComposition", { text: "ㄉ", selectionStart: 1, selectionEnd: 1 });
  await ime.send("Input.insertText", { text: "ㄉ" });
  await expect(total).toHaveValue("12");
  await expect(total).toHaveCSS("cursor", "ew-resize");
  await total.press("End");
  await page.keyboard.insertText("公克");
  await expect(total).toHaveValue("12");
  await page.keyboard.insertText("．５");
  await expect(total).toHaveValue("12.5");
});
