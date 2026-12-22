import { expect, it } from "vitest";
import { feedOptions, portionPatch, chosenLines, feedIssue } from "./feedOptions";
import { emptyFeed } from "./draft";
import type { Material, SourceRecord } from "@/api/types";
const source = { id: 1, source: "test", pond: "A", day: "2026-02-10", kind: "蝦苗餵食" };
it("原表餌料只帶名稱，混合料號拆開、添加劑與劑量不帶入", () => {
  const items = feedOptions(
    [],
    [
      {
        ...source,
        fields: {
          "09:00 餌料": "藻",
          "10:00 餌料": "飼料#1, 飼料#2",
          "11:00 餌料": "添加劑",
          "11:00 數量（原表）": "3ppm",
          "12:00 餌料": "藻",
        },
      },
    ],
  );
  expect(items.map((x) => x.code)).toEqual(["藻", "飼料#1", "飼料#2"]);
  expect(portionPatch(items[0])).not.toHaveProperty("offered");
  expect(
    feedOptions([], [{ ...source, kind: "月料號", fields: { 月料號: "0+1" } }]).map((x) => x.code),
  ).toEqual(["0", "1"]);
});
it("空白列不佔混料，實投零及目視無殘餌均保留", () => {
  const rows = chosenLines([
    emptyFeed(),
    { ...emptyFeed(), code: "A", offered: "0" },
    { ...emptyFeed(), code: "B", residualSeen: "false" },
  ]);
  expect(rows).toHaveLength(2);
  expect(feedIssue(rows, false)).toBe("");
  expect(feedIssue([], true)).toBe("");
  expect(feedIssue([], false)).toContain("選擇餌料");
});
it("這池最近用過的料排前面，沒用過的維持原順序", () => {
  const item = (code: string): Material => ({
    id: code,
    version: 1,
    site: "annan",
    category: "feed",
    code,
    name: code,
    unit: "g",
    active: true,
  });
  const known = ["A", "B", "C", "D"].map(item);
  const row = (day: string, code: string) => ({
    ...source,
    day,
    kind: "催熟生殘餌",
    fields: { "09:00 餌料": code, "09:00 投餌（g）": "10" },
  });
  const order = (rows: SourceRecord[]) => feedOptions(known, rows).map((x) => x.code);
  expect(order([])).toEqual(["A", "B", "C", "D"]);
  expect(order([row("2026-02-01", "B"), row("2026-02-03", "D")])).toEqual(["D", "B", "A", "C"]);
});
