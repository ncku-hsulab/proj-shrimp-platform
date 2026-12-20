import { stepAmount } from "@ui";
import { describe, expect, it } from "vitest";
import {
  availableUnits,
  clearedAmounts,
  hasAmounts,
  quantityStep,
  reviewPortionChange,
} from "./quantity";

describe("用量與餐次", () => {
  it("第一餐不可再減，實投的零與空白不同", () => {
    expect(stepAmount("1", 1, 1, -1)).toBe("1");
    expect(stepAmount("", 1, 1, 1)).toBe("1");
    expect(stepAmount("1", 1, 0, -1)).toBe("0");
    expect(hasAmounts({ offered: "0" })).toBe(true);
    expect(hasAmounts({ offered: "" })).toBe(false);
    expect(hasAmounts({ residualSeen: "false" })).toBe(true);
  });
  it("小數與手動精度保留", () => {
    expect(stepAmount("0.2", quantityStep("kg"), 0, 1)).toBe("0.3");
    expect(stepAmount("0.05", quantityStep("mL"), 0, 1)).toBe("1.05");
    expect(stepAmount("0.03", quantityStep("L"), 0, -1)).toBe("0");
  });
  it("已登錄的品號只能用同類單位，換料可清空用量及觀察，保留其他欄位", () => {
    expect(availableUnits({ materialId: "1", unit: "mL" })).toEqual(["mL", "L"]);
    expect(availableUnits({ materialId: "2", unit: "顆" })).toEqual(["顆"]);
    const line = { code: "AB", planned: "0", residualSeen: "false", offered: "8", lot: "B" };
    expect({ ...line, ...clearedAmounts(line) }).toEqual({
      code: "AB",
      planned: "",
      residualSeen: "",
      offered: "",
      lot: "B",
    });
  });
});

describe("產品批號跟隨添加劑品項", () => {
  const product = { materialId: "A", code: "A-01", unit: "mL", lot: "A-LOT-221" };
  const replacement = { materialId: "C", code: "C-01", unit: "g" };

  it("先填批號後選品項、原品項改版和只換單位都不清批號", () => {
    expect(reviewPortionChange({ lot: product.lot, unit: "g" }, replacement, true)).toBeUndefined();
    const beforePick = { lot: product.lot, unit: "g", amount: "1" };
    const firstPick = reviewPortionChange(
      beforePick,
      { materialId: "A", code: "A-01", unit: "mL" },
      true,
    );
    expect(firstPick?.clearLot).toBe(false);
    expect({ ...beforePick, ...firstPick?.patch, ...clearedAmounts(beforePick) }).toMatchObject({
      lot: product.lot,
      unit: "mL",
      amount: "",
    });
    expect(
      reviewPortionChange(product, { materialId: "A", code: "A-01", materialVersion: "2" }, true),
    ).toBeUndefined();
    expect(reviewPortionChange(product, { code: " a-01 ", unit: "mL" }, true)).toBeUndefined();
    const review = reviewPortionChange({ ...product, amount: "0.005" }, { unit: "L" }, true);
    expect(review?.clearLot).toBe(false);
    expect({ ...product, ...review?.patch }).toMatchObject({ lot: product.lot, unit: "L" });
  });

  it("尚未填量時改選同單位或不同單位的品項，都要先確認清除批號", () => {
    for (const patch of [replacement, { ...replacement, unit: "mL" }]) {
      const review = reviewPortionChange(product, patch, true);
      expect(review).toEqual({
        patch: { ...patch, lot: "" },
        clearLot: true,
        reviewAmounts: false,
      });
    }
    expect(product.lot).toBe("A-LOT-221");
  });

  it("換品項不論沿用數字或重填都清原批號，原草稿不變", () => {
    const original = { ...product, amount: "2.5" };
    const review = reviewPortionChange(original, replacement, true)!;
    expect(review.reviewAmounts).toBe(true);
    expect({ ...original, ...review.patch }).toMatchObject({
      ...replacement,
      lot: "",
      amount: "2.5",
    });
    expect({ ...original, ...review.patch, ...clearedAmounts(original) }).toMatchObject({
      ...replacement,
      lot: "",
      amount: "",
    });
    expect(original).toEqual({ ...product, amount: "2.5" });
  });

  it("手動料號逐字輸入不打斷，大小寫和前後空白不算換料", () => {
    const manual = { code: " abc ", unit: "g", offered: "0" };
    expect(
      reviewPortionChange(manual, { code: "ABC", unit: "g", materialId: "A" }, false),
    ).toBeUndefined();
    expect(reviewPortionChange(manual, { code: "ABC2", materialId: "" }, false)).toBeUndefined();
    expect(reviewPortionChange(manual, replacement, false)?.reviewAmounts).toBe(true);
    const leaving = reviewPortionChange(
      { ...manual, materialId: "A" },
      { code: "", materialId: "", unit: "g" },
      false,
    );
    expect(leaving?.reviewAmounts).toBe(true);
    expect(leaving?.patch).not.toHaveProperty("lot");
  });
});
