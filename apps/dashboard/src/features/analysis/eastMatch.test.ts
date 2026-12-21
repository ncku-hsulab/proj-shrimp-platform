import { it, expect } from "vitest";
import { eastOptions } from "./eastMatch";
const a = {
  id: "1",
  name: "A101_20240101",
  family: "F1",
  mother: "A101",
  genes: "",
  source: "",
  pond: "P",
  points: [{ day: "2024-08-09", grams: 1 }],
};
const h = { ...a, id: "2", name: "2024-01-12 放苗", family: "F1, F3", mother: a.name };
it("花蓮母蝦欄存完整來源批次碼，家系一致才建議", () => {
  const { automatic } = eastOptions([a], [a], [h]);
  expect(automatic?.source?.strength).toBe(1);
  expect(automatic?.items).toEqual([h]);
  for (const row of [
    { ...h, mother: a.mother },
    { ...h, family: "F2" },
    { ...h, mother: "A101_20240102" },
  ]) {
    expect(eastOptions([a], [a], [row]).automatic).toBeUndefined();
  }
});
it("正式批次 ID 優先且不以同名覆蓋衝突", () => {
  const local = { ...a, batchId: "L" };
  const remote = { ...h, batchId: "L", mother: "" };
  expect(eastOptions([local], [local], [h, remote]).automatic?.source?.strength).toBe(2);
  expect(eastOptions([local], [local], [{ ...h, batchId: "R" }]).automatic).toBeUndefined();
});
it("本場或對照批次重複時保留手動選擇", () => {
  expect(eastOptions([a], [a, { ...a, genes: "other" }], [h]).automatic).toBeUndefined();
  expect(eastOptions([a], [a], [h, { ...h, name: "其他池" }]).automatic).toBeUndefined();
});
it("多批家系預選最近秤重的相符批次，不將其他批次混入", () => {
  const b = { ...a, id: "b", name: "A101_20240501" };
  const recent = {
    ...h,
    name: "other",
    mother: b.name,
    points: [{ day: "2024-10-10", grams: 22 }],
  };
  expect(eastOptions([a, b], [a, b], [h, recent]).automatic?.items).toEqual([recent]);
});
it("花蓮場優先於安南副本，花蓮多筆有衝突時不自動選", () => {
  const copy = { ...a, name: a.name + "(花蓮)" };
  expect(eastOptions([a], [a, copy], [h]).automatic?.items).toEqual([h]);
  expect(eastOptions([a], [a, copy], [h, { ...h, name: "其他池" }]).automatic).toBeUndefined();
});
