import { expect, it } from "vitest";
import type { Leg } from "@/api/types";
import { currentStay, hatchAge, elapsedDays } from "./residence";

function leg(day: number, delta: number, cycleId = "A"): Leg {
  return {
    cycleId,
    at: "2026-03-0" + day + "T10:00:00+08:00",
    eventId: String(day),
    site: "annan",
    pond: "LR1",
    sex: "mixed",
    reason: "transfer",
    delta,
  };
}
it("retains arrival for added stock and sex changes within one event", () => {
  const legs = [leg(1, 5, "old"), leg(2, 4), leg(3, -4), leg(3, 4), leg(4, 6)];
  expect(currentStay(legs, "A")).toEqual({
    entered: leg(2, 4).at,
    latest: leg(4, 6).at,
    count: 10,
  });
});
it("tracks a fresh stay after full withdrawal, even in the same cycle", () => {
  const legs = [leg(1, 5), leg(2, -5)];
  expect(currentStay(legs, "A")).toBeUndefined();
  expect(currentStay([...legs, leg(3, 7)], "A")?.entered).toBe(leg(3, 7).at);
});
it("calculates elapsed dates at Taiwan midnight and declines unverified hatch dates", () => {
  const now = "2026-02-01T16:01:00Z";
  const earlier = "2026-02-01T15:59:00Z";
  expect(elapsedDays(earlier, now)).toBe(1);
  expect(hatchAge(earlier, now)).toBe(1);
  expect(hatchAge(now, now)).toBe(0);
  expect(hatchAge(undefined, now)).toBeUndefined();
  expect(hatchAge("bad date", now)).toBeUndefined();
  expect(hatchAge(now, earlier)).toBeUndefined();
  expect(hatchAge(now, now, earlier)).toBeUndefined();
});
