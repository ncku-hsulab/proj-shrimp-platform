import { expect, it } from "vitest";
import { mass, massInGrams } from "./mass";
import { shortFcrReason } from "@/features/month/fcrReason";

it("蝦苗以毫克顯示，實測 0 與公克讀值維持原樣", () => {
  expect(mass(0.0042)).toBe("4.2 mg");
  expect(mass(0.00035)).toBe("0.35 mg");
  expect(massInGrams(0.0994)).toBe("99.4 mg");
  expect(massInGrams(0.1)).toBe("0.10");
  expect(mass(0)).toBe("0.00 g");
  expect(massInGrams(19.366)).toBe("19.37");
});

it("FCR 原因縮成欄位可讀的短語，未知原因不臆測", () => {
  expect(shortFcrReason("前月或本月缺少有效秤重")).toBe("缺秤重");
  expect(shortFcrReason("同月秤重間有存量異動，無法比對全池增重")).toBe("存量有異動");
  expect(shortFcrReason("新的原因")).toBe("無法計算");
  expect(shortFcrReason()).toBe("無法計算");
});
