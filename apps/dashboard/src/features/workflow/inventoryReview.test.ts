import { expect, it } from "vitest";
import { recentGroups, initialGroup, sourceHints, labelBatch } from "./inventoryReview";

const step = {
  batch: "A0001_20250201",
  day: "2025-03-01",
  origin: "A",
  pond: "B",
  kind: "移池",
  family: "F",
  amount: "1,200 尾",
  source: "sheet",
};
it("只建議最後一次移入的群體，重量不能當作尾數", () => {
  expect(recentGroups([step], "A")).toEqual([]);
  const next = { ...step, batch: "two" };
  expect(recentGroups([step, next, { ...step, day: "2025-02-28" }], "B")).toEqual([step, next]);
  expect(initialGroup(step).count).toBe("1200");
  expect(initialGroup({ ...step, amount: "120 kg" }).count).toBe("");
  expect(recentGroups([{ ...step, kind: "清池" }], "B")).toEqual([]);
  expect(labelBatch("monthly-id", "F", step)).not.toContain("monthly");
});
it("較晚的空池月報和數量衝突保留提示，較早的月報不蓋過後續移動", () => {
  const report = {
    ...step,
    day: "2025-04",
    kind: "月報池況",
    id: 1,
    fields: { "月報池況（原文）": "月報列為空池" },
  };
  expect(sourceHints([report], step.day).vacant).toBe(report);
  expect(sourceHints([report], "2025-05-01").vacant).toBeUndefined();
  expect(
    sourceHints([{ ...report, fields: { 推估尾數: "150", 月報推估尾數: "140" } }], step.day)
      .amounts,
  ).toHaveLength(2);
});
