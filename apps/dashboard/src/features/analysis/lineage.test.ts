import { expect, it } from "vitest";
import { batchRows, growth, groupLineages } from "./lineage";
const row = {
  id: "1",
  name: "S1",
  mother: "M01",
  family: "F1",
  genes: "T2",
  source: "測試",
  pond: "P1",
  points: [
    { day: "2024-02-28", grams: 2 },
    { day: "2024-03-01", grams: 3 },
  ],
};
it("按母蝦找出不同池段，保留批次與基因的區別", () => {
  const rows = [row, { ...row, id: "2", name: "S2", pond: "P2", genes: "D4" }];
  expect(groupLineages(rows, "mother", "m01")).toEqual([["M01", rows]]);
  expect(groupLineages(rows, "family", "d4")).toEqual([["F1", [rows[1]]]]);
});
it("期間日增重使用實際曆日，同日量測不推算", () => {
  expect(growth(row)).toMatchObject({ days: 2, adg: 0.5, gain: 50 });
  expect(growth({ ...row, points: [row.points[0], row.points[0]] }).adg).toBeUndefined();
});
it("同批次跨池只列一次，按池位查找則保留各次在池紀錄", () => {
  const split = { ...row, id: "2", pond: "P2", points: [] };
  const rows = [row, split];
  for (const mode of ["family", "mother", "name"] as const) {
    expect(batchRows(rows, mode).map((b) => b.items)).toEqual([rows]);
  }
  expect(batchRows(rows, "pond")).toHaveLength(2);
  expect(batchRows([row, { ...split, mother: "M2" }], "family")).toHaveLength(2);
  expect(
    batchRows(
      [
        { ...row, batchId: "a" },
        { ...split, batchId: "b" },
      ],
      "name",
    ),
  ).toHaveLength(2);
  expect(
    batchRows(
      [
        { ...row, batchId: "a" },
        { ...split, batchId: "a", name: "改名" },
      ],
      "family",
    ),
  ).toHaveLength(1);
});
