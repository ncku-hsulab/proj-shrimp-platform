import { expect, test } from "vitest";
import { cleanNumber, composed, keyDigit } from "./numberEntry";

test("全形、逗號與單位整理成數字", () => {
  expect(cleanNumber("１２．５")).toBe("12.5");
  expect(cleanNumber("1,234 g")).toBe("1234");
  expect(cleanNumber("ㄅㄆ中")).toBe("");
});
test("注音開啟時依按鍵取數字，無法辨識則保留原值", () => {
  const keys = ["Digit1", "Digit2", "Period", "Numpad5"].map((code) => keyDigit(code)).join("");
  expect(composed("", false, "ㄅㄉ", keys)).toBe("12.5");
  expect(composed("3", false, "ㄅ", "1")).toBe("31");
  expect(composed("3", true, "ㄅ", "1")).toBe("1");
  expect(composed("3", false, "中", "")).toBe("3");
  expect(composed("3.5", false, "ㄡ", ".")).toBe("3.5");
});
