import { expect, test } from "vitest";
import { daysWaiting } from "./waiting";

test("等待天數依台北日期，未來時間不出現負數", () => {
  expect(daysWaiting("2026-12-20T23:50:00+08:00", "2026-12-21T00:10:00+08:00")).toBe(1);
  expect(daysWaiting("2026-12-21T00:10:00+08:00", "2026-12-20T17:00:00Z")).toBe(0);
  expect(daysWaiting("2026-12-14T09:00:00+08:00", "2026-12-21T08:00:00+08:00")).toBe(7);
  expect(daysWaiting("2026-12-22T09:00:00+08:00", "2026-12-21T08:00:00+08:00")).toBe(0);
});
