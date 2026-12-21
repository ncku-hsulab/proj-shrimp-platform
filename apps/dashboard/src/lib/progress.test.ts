import { expect, it } from "vitest";
import type { Pond } from "@/api/types";
import { remaining, stageProgress, taskProgress } from "./progress";

const now = "2026-12-22T00:30:00+08:00";
const pond = (code: string, extra: Partial<Pond> = {}) =>
  ({
    site: "annan",
    zone: "預苗區",
    code,
    status: "active",
    cycleId: code,
    holdings: [{ batchId: "b", sex: "mixed", count: 5 }],
    tagged: 0,
    todayFeeds: 0,
    ...extra,
  }) as Pond;
const ponds = [
  pond("LR1", { waterAt: "2026-12-21T16:10:00Z", todayFeeds: 2 }),
  pond("LR2", { waterAt: "2026-12-21T15:50:00Z" }),
  pond("LR3", { status: "empty", cycleId: undefined, holdings: [] }),
];

it("以台北日界線計算，空池不算分母，未約定每日次數的作業不顯示", () => {
  const board = { ponds, now };
  expect(taskProgress(board, "annan", "nursery", "water")).toEqual({ done: 1, total: 2 });
  expect(taskProgress(board, "annan", "nursery", "feed")).toEqual({ done: 1, total: 2 });
  expect(taskProgress(board, "annan", "nursery", "check")).toBeUndefined();
  expect(stageProgress(board, "annan", "nursery")).toEqual({ done: 2, total: 4 });
  expect(stageProgress(board, "annan", "dispatch")).toBeUndefined();
});

it("每日作業繞回前面未登記的池，其他作業只往後", () => {
  const list = ["A", "B", "C"].map((c) => pond(c));
  expect(remaining(list, "B", (p) => p.code === "C")).toEqual(["A"]);
  expect(remaining(list, "B")).toEqual(["C"]);
  expect(remaining(list, "C")).toEqual([]);
});
