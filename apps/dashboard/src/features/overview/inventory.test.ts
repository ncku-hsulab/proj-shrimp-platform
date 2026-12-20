import { expect, it } from "vitest";
import type { SourceRecord } from "@/api/types";
import { pendingInventory, recentCategories, statusLabel, summaryFields } from "./inventory";

it("匯入資料不代表池位已清空，也不影響已開池或停用的狀態", () => {
  expect(statusLabel(true, "empty")).toBe("盤點待核");
  expect(statusLabel(false, "empty")).toBe("空池");
  expect(pendingInventory(true, { status: "empty" })).toBe(true);
  expect(pendingInventory(undefined, { status: "empty" })).toBe(false);
  expect(pendingInventory(true, { status: "active", cycleId: "current" })).toBe(false);
  expect(pendingInventory(true, { status: "disabled" })).toBe(false);
});
it("各類取最近一筆，保留零值和原單位", () => {
  const item: SourceRecord = {
    day: "2026-01-02",
    id: 1,
    kind: "日投料",
    pond: "A1",
    source: "test",
    fields: { "日投料量（g）": "0", 原缸號: "A1" },
  };
  const older = { ...item, day: "2026-01-01", id: 2 };
  const reading = { ...older, id: 3, kind: "水質", fields: { pH: "7.50" } };
  expect(recentCategories([item, older, reading])).toEqual([item, reading]);
  expect(summaryFields(item)).toEqual([["日投料量（g）", "0"]]);
  expect(summaryFields(reading)).toEqual([["pH", "7.50"]]);
});
