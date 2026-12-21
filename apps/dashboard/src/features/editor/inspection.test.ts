import { expect, it } from "vitest";
import { compareSample, sexBalance } from "./inspection";

it("公母合計只比對已計數的欄位，實數 0 與未填不同", () => {
  expect(sexBalance({ count: "10" })).toBeUndefined();
  expect(sexBalance({ count: "10", femaleCount: "4" })).toBeUndefined();
  expect(sexBalance({ count: "10", femaleCount: "11" })).toMatchObject({ state: "differs" });
  expect(sexBalance({ count: "10", femaleCount: "4", maleCount: "5" })).toMatchObject({
    state: "differs",
    difference: 1,
  });
  expect(sexBalance({ count: "4", femaleCount: "4", maleCount: "0" })).toMatchObject({
    state: "match",
  });
  expect(sexBalance({ femaleCount: "4", maleCount: "5" })).toEqual({ state: "suggest", sexed: 9 });
});

it("與上次均重比較，變輕或超過兩倍才提醒，未滿一天不算日增重", () => {
  const last = { at: "2026-12-10T08:00:00+08:00", mean: 10 };
  expect(compareSample(12, last, "2026-12-20T08:00:00+08:00")).toEqual({
    change: 2,
    perDay: 0.2,
    check: undefined,
  });
  expect(compareSample(9, last, "2026-12-20T08:00:00+08:00")?.check).toBe("lighter");
  expect(compareSample(21, last, "2026-12-20T08:00:00+08:00")?.check).toBe("doubled");
  expect(compareSample(11, last, "2026-12-10T20:00:00+08:00")?.perDay).toBeUndefined();
  expect(compareSample(11, last, "2026-12-09T08:00:00+08:00")).toBeUndefined();
});
