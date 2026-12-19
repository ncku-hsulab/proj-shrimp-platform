import { describe, expect, it } from "vitest";
import type { FeedDay, Reading } from "@/api/types";
import { calendarDates, dayMark } from "./calendar";
import { feedingSeries, measurementSeries } from "./reportSeries";

const base: FeedDay = {
  date: "2028-02-27",
  meals: 1,
  stopped: false,
  missingOffers: 0,
  otherUnits: false,
};
describe("投料月曆", () => {
  it("台北作業日跨閏月不使用本機時區", () => {
    expect(calendarDates("2028-02").offset).toBe(2);
    expect(calendarDates("2028-02").dates.at(-1)).toBe("2028-02-29");
    expect(calendarDates("2027-02").dates).toHaveLength(28);
    expect(calendarDates("2027-12").dates).toHaveLength(31);
  });
  it("有無在養、停餌、零值和缺漏各有不同標示", () => {
    expect(dayMark(undefined, false).state).toBe("outside");
    expect(dayMark(undefined, true).state).toBe("missing");
    expect(dayMark({ ...base, offeredG: 0 }, true).label).toBe("0");
    expect(dayMark({ ...base, stopped: true, offeredG: 0 }, true).label).toBe("停餌");
    expect(dayMark({ ...base, otherUnits: true }, true).label).toBe("另計");
    expect(dayMark({ ...base, missingOffers: 1 }, true).label).toBe("未填");
    expect(dayMark({ ...base, offeredG: 3, missingOffers: 1 }, true).label).toBe("3*");
  });
  it("空白日期截斷投料趨勢，不把停餌丟掉", () => {
    const series = feedingSeries([
      { ...base, offeredG: 15 },
      { ...base, date: "2028-03-01", offeredG: 0, stopped: true },
    ])[0];
    expect(series.points.map((p) => p.value)).toEqual([15, null, 0]);
    expect(series.points[2].note).toBe("停餌");
  });
  it("pH 區間不取平均，另保留微量和零值", () => {
    const water: Reading[] = [
      { at: "2028-03-01T08:00:00+08:00", data: { kind: "routine", ph: 7.9, tan: 0 } },
      {
        at: "2028-03-02T08:00:00+08:00",
        data: { kind: "routine", phMin: 7.7, phMax: 8.1, tan: 0.00001 },
      },
    ];
    expect(measurementSeries(water, "ph").map((s) => s.points.map((p) => p.value))).toEqual([
      [7.9, null],
      [null, 7.7],
      [null, 8.1],
    ]);
    expect(measurementSeries(water, "tan")[0].points.map((p) => p.value)).toEqual([0, 0.00001]);
    expect(measurementSeries(water, "oxygen")).toEqual([]);
  });
});
