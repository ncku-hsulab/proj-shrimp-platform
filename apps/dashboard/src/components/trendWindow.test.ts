import { expect, it } from "vitest";
import { extent, recent, within } from "./trendWindow";
it("uses Taipei dates and includes both endpoints across leap day", () => {
  const range = extent(["2024-03-01", "2024-01-01", "2024-02-28T16:00:00Z"]);
  expect(range).toEqual({ start: "2024-01-01", end: "2024-03-01" });
  const last = recent(range, 2);
  expect(last.start).toBe("2024-02-29");
  expect(recent(range, 365)).toEqual(range);
  const points = [
    { date: "2024-02-28", value: 7 },
    { date: "2024-02-28T16:00:00Z", value: 0 },
    { date: "2024-03-01", value: null },
  ];
  expect(within([{ name: "a", points }], last)[0].points).toEqual(points.slice(1));
});
