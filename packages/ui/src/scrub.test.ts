import { describe, expect, it } from "vitest";
import { nudgeStep, scrubTicks, stepAmount } from "./scrub";

describe("拖曳數值", () => {
  it("沒有填值時往左滑不會製造實測零，原路拖回保留輸入精度", () => {
    expect(stepAmount("", 1, 0, -5)).toBe("");
    expect(stepAmount("", 1, 1, 1)).toBe("1");
    expect(stepAmount("0.20", 1, 0, 0)).toBe("0.20");
    expect(stepAmount("0.128", 0.1, 0, 3)).toBe("0.428");
    expect(stepAmount("2e-3", 0.1, 0, 1)).toBe("0.102");
    expect(stepAmount("1.000", 1, 1, -1)).toBe("1.000");
  });

  it("滑過上下限時停在邊界，不會回繞", () => {
    expect(stepAmount("5", 1, 1, -100)).toBe("1");
    expect(stepAmount("12", 1, 0, 500, 100)).toBe("100");
    expect(stepAmount("42", 1, 0, -42)).toBe("0");
  });

  it("長距離來回時使用相同刻度，短程保持一格", () => {
    expect(scrubTicks(2, true)).toBe(0);
    expect(scrubTicks(-6, true)).toBe(-1);
    expect(scrubTicks(60, true)).toBe(10);
    expect(scrubTicks(72, true)).toBe(30);
    expect(scrubTicks(-72, true)).toBe(-30);
    expect(scrubTicks(72, false)).toBe(12);
    expect(nudgeStep(0.1, false, false, true)).toBe(0.01);
    expect(nudgeStep(1, true, false, true)).toBe(1);
    expect(nudgeStep(1, true, true, false)).toBe(10);
  });
});
