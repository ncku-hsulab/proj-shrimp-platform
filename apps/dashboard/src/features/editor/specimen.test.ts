import { describe, expect, it } from "vitest";
import { sampleReadings, stageSummary } from "./specimen";

describe("鏡檢核對", () => {
  it("零尾與未測分開，沒有有效分母不顯示百分比", () => {
    expect(sampleReadings({ sampleCount: "50", dead: "", deformed: "" })).toEqual([]);
    expect(sampleReadings({ dead: "0", sampleCount: "0" })[0]).toMatchObject({
      percent: undefined,
      exceeds: false,
    });
    expect(sampleReadings({ deformed: "1", sampleCount: "0" })[0].exceeds).toBe(true);
    expect(sampleReadings({ dead: "2" })[0].percent).toBeUndefined();
  });

  it("兩個計數各自使用樣本尾數，不能相加或以全缸尾數為分母", () => {
    const counts = sampleReadings({
      sampleCount: "10",
      dead: "6",
      deformed: "7",
      estimatedCount: "12000",
    });
    expect(counts.map((row) => row.percent)).toEqual(["60%", "70%"]);
    expect(counts.some((row) => row.exceeds)).toBe(false);
  });

  it("允許不填比例或只登一部分，提示缺少代號、重複與總和超限", () => {
    expect(stageSummary([{ stage: "PL12" }])).toEqual({ total: undefined, problem: "" });
    expect(stageSummary([{ stage: "Z", percent: "0" }])).toEqual({ total: 0, problem: "" });
    const observed = { stage: "N5", percent: "60" };
    expect(stageSummary([observed])).toEqual({ total: 60, problem: "" });
    expect(stageSummary([{ percent: "25" }]).problem).toContain("階段");
    expect(stageSummary([observed, { stage: " n5 " }]).problem).toContain("重複");
    expect(stageSummary([observed, { stage: "Z2", percent: "40.01" }]).problem).toContain("超過");
  });
});
