import { describe, it, expect } from "vitest";
import type { FeedDay, GrowthPoint, Material, PondAnalysis } from "@/api/types";
import { consumption, forecast, usageByItem } from "./forecast";
import { offsetDate, cell, isDue } from "./Week";

const today = "2028-03-05";
const day = (offset: number) => offsetDate(today, offset);
const feed = (offset: number, offeredG?: number): FeedDay => ({
  date: day(offset),
  meals: 0,
  missingOffers: offeredG === undefined ? 1 : 0,
  offeredG,
  otherUnits: false,
  stopped: false,
});
const weight = (offset: number, weightG: number): GrowthPoint => ({
  id: String(offset),
  date: day(offset),
  weightG,
  stockChanged: false,
  sex: "mixed",
});
const pond: PondAnalysis = {
  cycleId: "A",
  pond: "6-1",
  usage: [],
  feeding: [feed(0, 1000)],
  weights: [weight(-1, 9), weight(0, 10)],
};
const grade = (code: string, fromWeightG: number): Material => ({
  active: true,
  site: "hualien",
  id: code,
  code,
  fromWeightG,
  name: code,
  unit: "g",
  category: "feed",
  packKg: 20,
  version: 1,
});
describe("管理循環與進貨需求", () => {
  it("依台北日曆計算七天，不以複測或其他檢驗延後例行巡池", () => {
    const recent = { ...pond, retestAt: today, tbcAt: today };
    expect(isDue(recent, today)).toBe(true);
    expect(isDue({ ...recent, routineAt: day(-7) + "T23:59:00+08:00" }, today)).toBe(true);
    expect(isDue({ ...recent, routineAt: day(-6) + "T00:00:00+08:00" }, today)).toBe(false);
    expect(day(-5)).toBe("2028-02-29");
    expect(cell().grade).toBe("unknown");
    expect(cell({ ...feed(-1, 0), stopped: true }).grade).toBe("paused");
    expect(cell(feed(-1, 0)).grade).toBe("filled");
    expect(cell({ ...feed(-1, 130), otherUnits: true }).grade).toBe("partial");
  });
  it("依近十、二十、三十天回推，空值不補零，確認停餌列入分母", () => {
    const p = {
      ...pond,
      feeding: [feed(-10, 1000), feed(-9), { ...feed(-1, 55), otherUnits: true }, feed(1, 500)],
    };
    expect(consumption(p, today)).toMatchObject({ days: 1, dailyKg: 1, span: 20, omitted: 2 });
    expect(
      consumption(
        {
          ...p,
          feeding: [...p.feeding, feed(-20, 1), feed(-9, 1000), { ...feed(0, 0), stopped: true }],
        },
        today,
      ),
    ).toMatchObject({ days: 2, dailyKg: 0.5, span: 10 });
    expect(consumption({ ...p, feeding: [feed(-29, 40), feed(-30, 100)] }, today)).toMatchObject({
      days: 1,
      dailyKg: 0.04,
      span: 30,
    });
    expect(consumption({ ...p, feeding: [feed(-30, 100)] }, today).dailyKg).toBeUndefined();
  });
  it("沿用現有實投量，分兩個月計算含下限的換料日，同池不重複計數", () => {
    const plan = forecast(
      [pond],
      [grade("A", 0), grade("B", 15), { ...grade("C", 16), active: false }],
      today,
    );
    expect(plan.rows[0]).toMatchObject({
      growth: 1,
      current: 10,
      changes: [{ day: 5, code: "B" }],
    });
    expect(plan.demand).toEqual([
      { code: "A", first: 4, second: 0, ponds: 1, packKg: 20 },
      { code: "B", first: 26, second: 30, ponds: 1, packKg: 20 },
    ]);
  });
  it("最近四個秤重日取區間中位數，單日不外推增重，負成長不倒推料階", () => {
    const rows = forecast(
      [
        {
          ...pond,
          weights: [
            weight(-60, 10),
            weight(-4, 20),
            weight(-3, 5),
            weight(-2, 7),
            weight(-1, 30),
            weight(0, 31),
          ],
        },
        { ...pond, weights: [weight(0, 10), weight(0, 9)] },
        { ...pond, weights: [weight(-1, 11), weight(0, 10)] },
      ],
      [],
      today,
    ).rows;
    expect(rows[0].growth).toBe(2);
    expect(rows[1].growth).toBeUndefined();
    expect(rows[1].current).toBe(9);
    expect(rows[2].growth).toBe(0);
  });
  it("缺體重時標為未分配，缺投料時不產生訂購量", () => {
    const p = forecast(
      [
        { ...pond, weights: [] },
        { ...pond, feeding: [] },
      ],
      [grade("A", 0)],
      today,
    );
    expect(p.demand).toEqual([{ code: "", first: 30, second: 30, ponds: 1 }]);
    expect(p.rows[1].dailyKg).toBeUndefined();
  });
  it("依相容單位分組，保持碳源與飼料獨立", () => {
    const line = { id: "a", date: today, amount: 1, unit: "g", code: "A", additive: false };
    const result = usageByItem([
      line,
      { ...line, unit: "kg" },
      { ...line, additive: true },
      { ...line, unit: "L", additive: true },
    ]);
    expect(result.map((r) => [r.unit, r.amount, r.days.size])).toEqual([
      ["g", 1001, 1],
      ["g", 1, 1],
      ["mL", 1000, 1],
    ]);
  });
});
