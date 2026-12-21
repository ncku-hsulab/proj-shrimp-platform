import { expect, it } from "vitest";
import { feedOptions, portionPatch, chosenLines, feedIssue } from "./feedOptions";
import { emptyFeed } from "./draft";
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
