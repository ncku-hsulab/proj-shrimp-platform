import { describe, expect, it } from "vitest";
import { alignRow, menuHeight } from "./position";

describe("選項與按鈕的對位", () => {
  const menu = {
    rowHeight: 44,
    edge: 12,
    limit: 800,
    header: 52,
    visible: 264,
    height: 322,
    scrollRoom: 660,
  };
  it.each([105, 225, 390, 685, 770])("選項可以捲到原來的位置 %d", (center) => {
    const row = 462;
    const { top, scroll } = alignRow({ ...menu, center, row });
    expect(top).toBeGreaterThanOrEqual(menu.edge);
    expect(top + menu.height).toBeLessThanOrEqual(menu.limit);
    expect(top + menu.header + row - scroll).toBe(center);
  });
  it("緊貼邊界時第一筆仍然可見", () => {
    expect(alignRow({ ...menu, center: 17, row: 22 })).toEqual({ top: 12, scroll: 0 });
  });
  it("短清單不必捲動", () => {
    const center = 370;
    expect(alignRow({ ...menu, scrollRoom: 0, center, row: 66 })).toEqual({ top: 252, scroll: 0 });
  });
  it("縮小視窗時最後一筆不會捲出清單", () => {
    expect(alignRow({ ...menu, limit: 334, center: 325, row: 902 })).toEqual({
      top: 12,
      scroll: 660,
    });
  });
});

describe("靠近視窗邊緣的長選單", () => {
  it.each([
    [640, 28, 272],
    [198, 954, 216],
    [410, 478, 442],
    [820, 28, 216],
  ])("按鈕中心 %d、選項 %d 時保留可操作的高度 %d", (center, row, expected) => {
    expect(menuHeight(center, 10, 834, 442, 50, row, 982)).toBe(expected);
  });
  it("短選單維持內容本來的高度", () => {
    expect(menuHeight(634, 10, 834, 100, 0, 28, 100)).toBe(100);
  });
});
