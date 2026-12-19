import { describe, expect, it } from "vitest";
import type { MonthReport, MonthRow } from "@/api/types";
import { csv } from "@/lib/download";
import { allPonds, batchLabels, matches, monthCsv, monthJson, monthSheets } from "./summary";

const openedAt = "2028-02-01T07:00:00+08:00";
const reopenedAt = "2028-02-21T11:00:00+08:00";
const closed: MonthRow = {
  pond: "12E-1",
  zone: "十二池區",
  status: "closed",
  cycle: { id: "old", openedAt, closedAt: reopenedAt },
  batchIds: ["a"],
  openingCount: 0,
  stocked: 120,
  movedIn: 0,
  movedOut: 20,
  sent: 0,
  received: 0,
  lost: 0,
  retired: 0,
  harvested: 100,
  closingCount: 0,
  activeDates: Array.from({ length: 21 }, (_, i) => "2028-02-" + String(i + 1).padStart(2, "0")),
  activeDays: 21,
  feedDays: 21,
  stoppedDays: 3,
  missingFeedDays: 0,
  missingOffers: 0,
  otherUnits: false,
  offeredG: 400.25,
  waterCount: 21,
  sensorWaterCount: 5,
  sampleDays: 3,
  latestWeightG: 12,
  latestAdg: 0.5,
  fcrReason: "前月缺少秤重",
  fcrMissingDays: 0,
};
const current: MonthRow = {
  ...closed,
  cycle: { id: "new", openedAt: reopenedAt },
  status: "active",
  batchIds: ["b"],
  stocked: 0,
  received: 80,
  closingCount: 80,
  movedOut: 0,
  harvested: 0,
  activeDates: Array.from({ length: 9 }, (_, i) => "2028-02-" + String(i + 21)),
  activeDays: 9,
  feedDays: 1,
  stoppedDays: 1,
  missingFeedDays: 8,
  offeredG: 0,
  waterCount: 5,
  sensorWaterCount: 0,
  sampleDays: 0,
  latestWeightG: undefined,
  latestAdg: undefined,
};
const report: MonthReport = {
  site: "hualien",
  month: "2028-02",
  asOf: "2028-02-29T23:59:59+08:00",
  generatedAt: "2028-03-16T12:01:00+08:00",
  revision: 123,
  rows: [closed, current],
};
const labels = batchLabels({
  now: report.generatedAt,
  revision: 123,
  ponds: [],
  shipments: [],
  batches: [
    { id: "a", name: "=測試來源" },
    { id: "b", name: "第二批" },
    { id: "other", name: "其他場批次" },
    { name: "未編碼" },
  ],
});

describe("全場月結", () => {
  it("同池兩期只計一座池，收成與期末帳列分開", () => {
    expect(allPonds(report.rows)).toEqual({
      ponds: 1,
      archived: 1,
      closing: 80,
      harvested: 100,
      water: 26,
      feed: 400.25,
    });
    expect(allPonds([current]).feed).toBe(0);
    expect(allPonds([{ ...current, offeredG: undefined }]).feed).toBeUndefined();
  });
  it("各場池號別名、狀態、區域與批次篩選仍能找到舊期", () => {
    expect(matches(closed, "hualien", "closed", "Ｅ１", labels)).toBe(true);
    expect(matches(closed, "hualien", "closed", "十二池區", labels)).toBe(true);
    expect(matches(current, "hualien", "closed", "E-1", labels)).toBe(false);
    expect(matches(current, "hualien", "gap", "第二批", labels)).toBe(true);
    expect(matches(closed, "hualien", "gap", "", labels)).toBe(false);
    expect(matches({ ...current, pond: "D1" }, "annan", "", "D01", labels)).toBe(true);
    expect(matches({ ...current, pond: "12D-1" }, "hualien", "", "D1", labels)).toBe(true);
  });
  it("匯出分列、保留零與缺值，每列標示示範狀態和日期界線", () => {
    const rows = monthCsv(report, true, labels);
    expect(rows).toHaveLength(3);
    for (const row of rows.slice(1)) {
      expect(row).toHaveLength(rows[0].length);
      expect(row[0]).toBe(true);
      expect(row[rows[0].indexOf("資料截至（台北）")]).toBe(report.asOf);
    }
    expect(rows.slice(1).map((row) => row[rows[0].indexOf("池期 ID")])).toEqual(["old", "new"]);
    expect(rows[2][rows[0].indexOf("已知實投 g")]).toBe(0);
    expect(rows[2][rows[0].indexOf("最近均重 g/尾")]).toBeUndefined();
    expect(csv(rows)).toContain('"\'=測試來源"');
    const data = monthJson(report, false, labels);
    expect(data.demo).toBe(false);
    expect(data.rows).toEqual(report.rows);
    expect(data.batches.map((b) => b.id)).toEqual(["a", "b"]);
    expect(JSON.stringify(data)).not.toContain("其他場批次");
  });
  it("Excel 首頁保留全場，待核分頁只列缺記池期", () => {
    const sheets = monthSheets(report, true, labels);
    expect(sheets.map((s) => s.name)).toEqual(["全場月結", "投料待核"]);
    expect(sheets[0].rows).toEqual(monthCsv(report, true, labels));
    expect(sheets[1].rows).toHaveLength(2);
    expect(sheets[1].rows[1][0]).toBe(true);
    expect(sheets[1].rows[1].at(-1)).toBe("new");
    expect(monthSheets({ ...report, rows: [closed] }, false, labels)).toHaveLength(1);
  });
  it("最近樣本與 FCR 全池估值分欄，保留原始推估日、缺漏與實投零", () => {
    const r: MonthRow = {
      ...current,
      latestWeightG: 11,
      latestSample: { date: "2028-02-29", batchId: "a", sex: "female" },
      offeredG: 48,
      fcr: 0,
      fcrReason: undefined,
      fcrStart: "2028-01-31",
      fcrEnd: "2028-02-27",
      fcrMissingDays: 2,
      fcrBasis: {
        previous: {
          lastWeightDate: "2028-01-31",
          meanWeightG: 6,
          estimateDate: "2028-01-15",
          estimatedCount: 80,
          biomassG: 480,
        },
        current: {
          lastWeightDate: "2028-02-27",
          meanWeightG: 8,
          estimateDate: "2028-01-15",
          estimatedCount: 80,
          biomassG: 640,
        },
        gainG: 160,
        offeredG: 0,
        completeDays: 25,
        incompleteDays: 2,
      },
    };
    const input = { ...report, rows: [r] };
    const [header, row] = monthCsv(input, false, labels);
    expect(row).toHaveLength(header.length);
    expect(Object.fromEntries(header.map((k, i) => [String(k), row[i]]))).toMatchObject({
      "最近均重 g/尾": 11,
      "最近均重批次 ID": "a",
      最近均重批次: "=測試來源",
      最近均重性別: "母",
      最近均重秤重日: "2028-02-29",
      "已知實投 g": 48,
      FCR: 0,
      "FCR 前月末次秤重日": "2028-01-31",
      "FCR 前月均重 g/尾": 6,
      "FCR 前月生物量 g": 480,
      "FCR 本月末次秤重日": "2028-02-27",
      "FCR 本月均重 g/尾": 8,
      "FCR 本月生物量 g": 640,
      "FCR 本月推估日": "2028-01-15",
      "FCR 本月推估尾數": 80,
      "FCR 區間推估增重 g": 160,
      "FCR 區間已知實投 g": 0,
      "FCR 完整日數": 25,
      "FCR 缺漏日數": 2,
    });
    const sheets = monthSheets(input, false, labels);
    expect(sheets[0].rows).toEqual([header, row]);
    const focused = sheets.find((s) => s.name === "FCR 核對");
    expect(focused?.rows).toHaveLength(2);
    const [keys, values] = focused!.rows;
    expect(values).toHaveLength(keys.length);
    expect(values[keys.indexOf("池期 ID")]).toBe(r.cycle.id);
    expect(values[keys.indexOf("FCR 區間已知實投 g")]).toBe(0);
    expect(values[keys.indexOf("FCR 本月推估日")]).toBe("2028-01-15");
    const json = monthJson(input, false, labels);
    expect(json.rows[0].fcrBasis).toEqual(r.fcrBasis);
    expect(json.batches.map((b) => b.id)).toEqual(["b", "a"]);
  });
  it("缺少秤重區間不填零日，整池樣本與未抽樣分開", () => {
    const partial: MonthRow = {
      ...closed,
      latestSample: { date: "2028-02-03", sex: "mixed" },
      fcrBasis: {
        previous: {},
        current: { lastWeightDate: "2028-02-03", meanWeightG: 12 },
        completeDays: 0,
        incompleteDays: 0,
      },
    };
    const [header, row, none] = monthCsv({ ...report, rows: [partial, current] }, true, labels);
    expect(row[header.indexOf("最近均重批次")]).toBe("整池");
    expect(row[header.indexOf("最近均重性別")]).toBe("混養");
    expect(row[header.indexOf("FCR 本月均重 g/尾")]).toBe(12);
    expect(row[header.indexOf("FCR 前月均重 g/尾")]).toBeUndefined();
    expect(row[header.indexOf("FCR 完整日數")]).toBeUndefined();
    expect(row[header.indexOf("FCR 缺漏日數")]).toBeUndefined();
    expect(none[header.indexOf("最近均重批次")]).toBeUndefined();
    expect(none[header.indexOf("最近均重性別")]).toBeUndefined();
  });
});
