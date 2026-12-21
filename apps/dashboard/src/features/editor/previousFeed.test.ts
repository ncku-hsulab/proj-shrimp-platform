import { expect, it } from "vitest";
import type { Event, FeedLine } from "@/api/types";
import type { FeedOption } from "./feedOptions";
import { previousFeed } from "./previousFeed";

const options: FeedOption[] = ["A", "B"].map((code) => ({
  code,
  name: code,
  category: "feed",
  unit: "g",
}));
function meal(id: string, day: string, n: number, lines: FeedLine[], extra: Partial<Event> = {}) {
  return {
    id,
    at: day + "T0" + n + ":00:00+08:00",
    kind: "feed",
    site: "annan",
    pond: "LR1",
    cycleId: "c1",
    data: { observation: { feed: { mode: "meal", day, meal: n, lines } } },
    ...extra,
  } as Event;
}
const g = (code: string, offered?: number): FeedLine => ({ code, unit: "g", offered });
const today = { cycleId: "c1", day: "2026-12-22" };

it("取前一個作業日的同餐，不取今天、別的池期或已更正的紀錄", () => {
  const events = [
    meal("today", "2026-12-22", 1, [g("A", 9)]),
    meal("old", "2026-12-20", 1, [g("A", 1)]),
    meal("y1", "2026-12-21", 1, [g("A", 5)]),
    meal("y2", "2026-12-21", 2, [g("B", 6)]),
    meal("fixed", "2026-12-21", 3, [g("B", 99)], { replacedBy: "x" }),
    meal("other", "2026-12-21", 4, [g("B", 77)], { cycleId: "c0" }),
  ];
  expect(previousFeed(events, options, { ...today, meal: 1 })).toMatchObject({
    id: "y1",
    day: "2026-12-21",
    lines: [{ code: "A", offered: "5" }],
  });
  expect(previousFeed(events, options, { ...today, meal: 4 })?.id).toBe("y2");
  expect(previousFeed(events, options, { day: today.day })).toBeUndefined();
});

it("保留實投 0，不帶殘餌與原訂量，停用或單位不同的品項另外提示", () => {
  const row = { ...g("A", 0), planned: 8, residual: 2, residualSeen: true };
  const result = previousFeed(
    [meal("y", "2026-12-21", 1, [row, g("停用料", 4), { code: "B", unit: "kg", offered: 1 }])],
    [options[0], { ...options[1], material: { unit: "g" } as FeedOption["material"] }],
    today,
  );
  expect(result?.lines).toHaveLength(1);
  expect(result?.lines[0]).toMatchObject({ offered: "0", residual: "", planned: "" });
  expect(result?.skipped).toEqual(["停用料", "B"]);
});

it("只登原訂量的前一天沒有實投可帶入", () => {
  expect(
    previousFeed([meal("y", "2026-12-21", 1, [{ ...g("A"), planned: 5 }])], options, today),
  ).toBeUndefined();
});
