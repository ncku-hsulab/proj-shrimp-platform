import type { BroodSpawn } from "@/api/types";
import { formatTime } from "@/lib/time";
import { formatted, latestEggs, type Action, type Profile } from "./records";

export const spawnSteps = [
  { key: "waiting", label: "待產" },
  { key: "return", label: "待回缸" },
  { key: "hatch", label: "待確認孵化" },
  { key: "distribute", label: "待分苗" },
] as const;
type StepKey = (typeof spawnSteps)[number]["key"];
export type SpawnTask = {
  id: string;
  step: StepKey;
  profile: Profile;
  spawn?: BroodSpawn;
  action: Action;
  pond: string;
  detail: string;
};

// A mother can be waiting to return while an earlier spawn is still hatching,
// so one animal may appear under several steps. Oldest work comes first.
export function spawnTasks(profiles: Iterable<Profile>) {
  const tasks: (SpawnTask & { since: string })[] = [];
  for (const profile of profiles) {
    const { visit, animal } = profile;
    if (visit && !animal.retiredAt)
      tasks.push({
        id: visit.id,
        step: visit.spawnId ? "return" : "waiting",
        profile,
        action: visit.spawnId ? "return" : "spawn",
        pond: animal.pond,
        since: visit.departedAt,
        detail: formatTime(visit.departedAt) + " 移入",
      });
    for (const spawn of profile.pending) {
      const hatched = spawn.status === "hatched";
      const { eggs } = latestEggs(spawn);
      tasks.push({
        id: spawn.id,
        step: hatched ? "distribute" : "hatch",
        profile,
        spawn,
        action: hatched ? "distribute" : "hatch",
        pond: spawn.pond,
        since: spawn.spawnedAt,
        detail:
          hatched && spawn.n2 !== undefined
            ? "N2 " + formatted(spawn.n2) + " 尾"
            : eggs === undefined
              ? formatTime(spawn.spawnedAt) + " 產卵"
              : formatted(eggs) + " 顆卵",
      });
    }
  }
  return tasks.sort((a, b) => a.since.localeCompare(b.since));
}
