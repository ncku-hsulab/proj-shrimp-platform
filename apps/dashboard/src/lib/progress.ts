import type { Pond } from "@/api/types";
import type { Site } from "@/api/client";
import { localInput } from "./time";
import {
  actionsFor,
  eligiblePond,
  inStage,
  type Action,
  type Assignment,
  type Scope,
} from "./workflow";

// Only these two are recorded per pond and per day on the board. Other tasks
// have no agreed daily target, so they never show a count.
const daily = ["water", "feed"] as const;
type Daily = (typeof daily)[number];
export type Progress = { done: number; total: number };

export const isDaily = (task: Action): task is Daily => (daily as readonly string[]).includes(task);

export function doneToday(pond: Pond, task: Assignment, now: string) {
  const day = localInput(new Date(now)).slice(0, 10);
  if (task === "feed") return pond.todayFeeds > 0;
  const at = task === "water" ? pond.waterAt : task === "sample" ? pond.sampleAt : undefined;
  return !!at && localInput(new Date(at)).slice(0, 10) === day;
}

export function taskProgress(
  board: { ponds: Pond[]; now: string },
  site: Site,
  stage: Scope,
  task: Action,
): Progress | undefined {
  if (!isDaily(task)) return;
  const ponds = board.ponds.filter((p) => inStage(p, site, stage) && eligiblePond(p, task));
  if (!ponds.length) return;
  return { done: ponds.filter((p) => doneToday(p, task, board.now)).length, total: ponds.length };
}

export function stageProgress(
  board: { ponds: Pond[]; now: string },
  site: Site,
  stage: Scope,
): Progress | undefined {
  const all = actionsFor(stage).flatMap((task) => taskProgress(board, site, stage, task) ?? []);
  if (!all.length) return;
  return {
    done: all.reduce((sum, p) => sum + p.done, 0),
    total: all.reduce((sum, p) => sum + p.total, 0),
  };
}

// Ponds left in the visible order, starting after the one just opened. Without
// a daily state there is nothing to return to, so the round ends at the last.
export function remaining(ponds: Pond[], from: string, done?: (p: Pond) => boolean) {
  const start = ponds.findIndex((p) => p.code === from) + 1;
  const order = done ? [...ponds.slice(start), ...ponds.slice(0, start)] : ponds.slice(start);
  return order.filter((p) => p.code !== from && !done?.(p)).map((p) => p.code);
}
