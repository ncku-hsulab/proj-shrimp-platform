import { expect, it } from "vitest";
import type { BroodAnimal, BroodSpawn, BroodVisit } from "@/api/types";
import type { Profile } from "./records";
import { spawnTasks } from "./spawning";

function mother(tag: string, extra: Partial<Profile>, retiredAt?: string): Profile {
  return {
    animal: { id: tag, tag, pond: "M1", sex: "F", retiredAt } as BroodAnimal,
    visits: [],
    spawns: [],
    pending: [],
    movements: [],
    observations: [],
    ...extra,
  };
}
const visit = (id: string, departedAt: string, spawnId?: string) =>
  ({ id, departedAt, spawnId, pond: "SP1", from: "M1" }) as BroodVisit;
const spawn = (id: string, spawnedAt: string, status: string, n2?: number) =>
  ({ id, spawnedAt, status, n2, pond: "SP2", readings: [] }) as unknown as BroodSpawn;

it("同一母蝦可同時待回缸與待孵化，各步驟對應自己的作業", () => {
  const tasks = spawnTasks([
    mother("A", {
      visit: visit("v1", "2026-12-20T20:00:00+08:00", "s1"),
      pending: [spawn("s1", "2026-12-21T02:00:00+08:00", "spawned")],
    }),
    mother("B", { visit: visit("v2", "2026-12-19T20:00:00+08:00") }),
    mother("C", { pending: [spawn("s3", "2026-12-18T02:00:00+08:00", "hatched", 480)] }, "x"),
  ]);
  expect(tasks.map((t) => [t.profile.animal.tag, t.step, t.action])).toEqual([
    ["C", "distribute", "distribute"],
    ["B", "waiting", "spawn"],
    ["A", "return", "return"],
    ["A", "hatch", "hatch"],
  ]);
  expect(tasks[0].detail).toBe("N2 480 尾");
});
