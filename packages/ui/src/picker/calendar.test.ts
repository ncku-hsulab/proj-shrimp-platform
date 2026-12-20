import { it, expect, describe } from "vitest";
import {
  calendarPage,
  dateEntry,
  drillInto,
  fromInput,
  monthDays,
  moveCursor,
  shiftMonth,
  shiftDay,
  turnPage,
} from "./calendar";

describe("場務日期", () => {
  it.each(["20240229", "2024-2-29", "2024/02/29", "２０２４０２２９"])("接受 %s", (value) => {
    expect(fromInput(value, "date")).toBe("2024-02-29");
  });
  it.each([
    "2026-02-29",
    "21000229",
    "2000-11-31",
    "2026-01-00",
    "2026-13-18",
    "202612",
    "123456aa",
    "2026a0101",
    "00000000",
  ])("拒絕 %s", (value) => {
    expect(fromInput(value, "date")).toBeNull();
  });
  it("整月不可混入日期", () => {
    expect(fromInput("202612", "month")).toBe("2026-12");
    expect(fromInput("2026/9", "month")).toBe("2026-09");
    expect(fromInput("2026/09/20", "month")).toBeNull();
  });
  it("從月底翻頁時保留可用的日，跨年與閏年也相同", () => {
    expect(shiftMonth("2024-01-31", 1)).toBe("2024-02-29");
    expect(shiftMonth("2024-02-29", -12)).toBe("2023-02-28");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(monthDays("2024-02").at(-1)).toEqual({ day: 29, value: "2024-02-29", column: 5 });
  });
});

describe("日曆游標與日期視圖", () => {
  const range = { min: "2022-04-15", max: "2026-12-19" };
  const leap = calendarPage("date", "2024-02-29", range);

  it("依實際星期欄移到週首與週末，箭頭可以跨月", () => {
    expect(leap.firstColumn).toBe(5);
    expect(leap.values).toHaveLength(29);
    expect(moveCursor(leap, "Home")).toBe("2024-02-25");
    expect(moveCursor(leap, "End")).toBe("2024-03-02");
    expect(moveCursor(leap, "ArrowRight")).toBe("2024-03-01");
    expect(moveCursor(leap, "ArrowUp")).toBe("2024-02-22");
    expect(moveCursor(leap, "Enter")).toBeNull();
  });

  it("翻頁按月、加 Shift 按年，保持有效日期及上下限", () => {
    expect(moveCursor(leap, "PageDown")).toBe("2024-03-29");
    expect(moveCursor(leap, "PageUp", true)).toBe("2023-02-28");
    const last = calendarPage("date", "2026-11-30", range);
    expect(turnPage(last, 1)).toBe(range.max);
    expect(moveCursor(calendarPage("date", range.min, range), "ArrowLeft")).toBe(range.min);
  });

  it("選年度與月份時保留可用日期，部分可選月份仍可進入", () => {
    const years = calendarPage("year", "2024-02-29", range);
    expect(years.values).toHaveLength(12);
    expect(years.current).toBe("2024");
    expect([years.low, years.high]).toEqual(["2022", "2026"]);
    expect(drillInto(years, "2023")).toBe("2023-02-28");
    const months = calendarPage("month", "2022-05-08", range);
    expect(months.low).toBe("2022-04");
    expect(drillInto(months, "2022-04")).toBe(range.min);
    expect(moveCursor(months, "ArrowDown")).toBe("2022-08-08");
  });

  it("只選月份時不產生日期，年度以十二年為一頁", () => {
    const limits = { min: "1900-01", max: "2100-12" };
    const months = calendarPage("month", "2026-12", limits);
    expect(moveCursor(months, "ArrowRight")).toBe("2027-01");
    expect(moveCursor(months, "Home")).toBe("2026-10");
    expect(moveCursor(months, "PageDown")).toBe("2027-12");
    const years = calendarPage("year", "2026-12", limits);
    expect(turnPage(years, -1)).toBe("2014-12");
    expect(drillInto(years, "2024")).toBe("2024-12");
  });

  it("最早、最晚年度不超出四位數，焦點維持在可用儲存格", () => {
    const bounds = { min: "0001-01", max: "9999-12" };
    const first = calendarPage("year", bounds.min, bounds);
    const last = calendarPage("year", bounds.max, bounds);
    expect(first.values[0]).toBe("0001");
    expect(last.values.at(-1)).toBe("9999");
    expect(moveCursor(first, "ArrowLeft")).toBe(bounds.min);
    expect(moveCursor(last, "ArrowRight")).toBe(bounds.max);
  });
});

describe("鍵盤輸入預覽", () => {
  const range = { min: "2024-02-01", max: "2024-02-29" };

  it("輸入中不先報錯，完成且有效才允許套用", () => {
    expect(dateEntry("202402", "date", range)).toMatchObject({ value: null, invalid: false });
    expect(dateEntry("20240230", "date", range)).toMatchObject({ value: null, invalid: true });
    expect(dateEntry("２０２４０２２９", "date", range)).toMatchObject({
      value: range.max,
      invalid: false,
    });
  });

  it("超出可選日或月份只提示界線，不代為更改輸入值", () => {
    expect(dateEntry("20240131", "date", range)).toEqual({
      value: null,
      invalid: true,
      message: "最早可選 2024 年 2 月 1 日",
    });
    const months = { min: "2024-01", max: "2024-12" };
    expect(dateEntry("202501", "month", months)).toEqual({
      value: null,
      invalid: true,
      message: "最晚可選 2024 年 12 月",
    });
    expect(dateEntry("2024/1", "month", months).value).toBe(months.min);
  });
});
