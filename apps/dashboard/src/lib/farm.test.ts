import { describe, it, expect } from "vitest";
import { norm, matchesPond } from "./farm";
import { localInput, timestamp, dayCount } from "./time";
import { csv } from "./download";
import { growthSeries } from "./growth";
import type { Board, Pond, GrowthPoint } from "@/api/types";
const example: Pond = {
  site: "annan",
  code: "D1",
  zone: "檢疫室",
  status: "active",
  attention: false,
  version: 0,
  tagged: 0,
  holdings: [],
  todayFeeds: 0,
  todayGrams: 0,
  hasWeight: false,
  otherUnits: false,
};

describe("field identifiers", () => {
  it("only expands Hualien aliases at the Hualien site", () => {
    expect(norm("Ｄ１池", "annan")).toBe("D1");
    expect(norm("d1", "hualien")).toBe("12D-1");
    expect(norm("Ｅ–１池", "hualien")).toBe("12E-1");
    expect(norm("lr06 缸", "annan")).toBe("LR6");
    expect(matchesPond(example, "12D-1", [])).toBe(false);
    expect(matchesPond(example, "D1", [])).toBe(true);
  });
  it("uses Taiwan calendar days across UTC midnight and leap day", () => {
    expect(localInput(new Date("2026-12-31T16:00:00Z"))).toBe("2027-01-01T00:00");
    expect(timestamp("2026-12-31T23:59")).toBe("2026-12-31T23:59:00+08:00");
    expect(dayCount("2024-02-28", "2024-03-01")).toBe(2);
  });
  it("keeps CSV text as text with formulas, newlines, quotes and empty fields", () => {
    expect(csv([["=2+2", "  @甲", 0, -3, undefined, '備註 "A"\n第二行']])).toBe(
      '\uFEFF"\'=2+2","\'  @甲",0,-3,,"備註 ""A""\n第二行"',
    );
  });
  it("does not connect lines for mixed batches or sex across a shared pond", () => {
    const board: Board = {
      ponds: [],
      batches: [
        { id: "a", name: "甲" },
        { id: "b", name: "乙" },
      ],
      shipments: [],
      now: "",
      revision: 1,
    };
    const base: GrowthPoint = {
      id: "first",
      date: "2026-01-01",
      stockChanged: false,
      sex: "mixed",
      weightG: 3.1,
    };
    const rows: GrowthPoint[] = [
      base,
      { ...base, batchId: "a" },
      { ...base, batchId: "a", sex: "female" },
      { ...base, batchId: "b" },
      { ...base, batchId: "b", date: "2026-01-05", weightG: undefined },
    ];
    const series = growthSeries(board, rows);
    expect(series.map((v) => v.name)).toEqual(["整池 · 混養", "甲 · 混養", "甲 · 母", "乙 · 混養"]);
    expect(series[3].points.map((v) => v.value)).toEqual([3.1, null]);
  });
});
