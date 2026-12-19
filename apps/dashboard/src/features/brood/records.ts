import type {
  Batch,
  Board,
  BroodAnimal,
  BroodCommand,
  BroodMovement,
  BroodObservation,
  BroodSpawn,
  BroodView,
  BroodVisit,
} from "@/api/types";
import { fmt, norm } from "@/lib/farm";

export type Action = BroodCommand["action"];
export const shellStatusLabels = {
  changed: "補貼或更換",
  pending: "待核對",
  unmarked: "尚未貼標",
} satisfies Record<NonNullable<BroodCommand["shellStatus"]>, string>;
export const labels = {
  tag: "上眼標",
  move: "移缸",
  observe: "登記觀測",
  visit: "移出待產",
  spawn: "登記產卵",
  recordEggs: "補登卵況",
  return: "回原缸",
  hatch: "確認孵化",
  end: "結束產苗",
  distribute: "分配育苗缸",
  retire: "移除個體",
} satisfies Record<Action, string>;

export type Profile = {
  animal: BroodAnimal;
  batch?: Batch;
  visit?: BroodVisit;
  visits: BroodVisit[];
  spawns: BroodSpawn[];
  pending: BroodSpawn[];
  movements: BroodMovement[];
  observations: BroodObservation[];
  order?: BroodView["sameTimeOrder"];
};

// An eye tag can be reused. The visit and immutable animal IDs are the only
// safe way to associate older spawns and measurements with a specific mother.
export function indexProfiles(board: Board, brood: BroodView) {
  const batches = new Map(board.batches.map((batch) => [batch.id, batch]));
  const profiles = new Map<string, Profile>();
  const mothers = new Map<string, Profile>();
  for (const animal of [...brood.animals, ...brood.retired]) {
    profiles.set(animal.id, {
      animal,
      batch: batches.get(animal.batchId),
      order: brood.sameTimeOrder,
      visits: [],
      spawns: [],
      pending: [],
      movements: [],
      observations: [],
    });
  }
  for (const visit of brood.visits) {
    const profile = profiles.get(visit.animalId);
    if (!profile) continue;
    mothers.set(visit.id, profile);
    profile.visits.push(visit);
    if (profile.animal.visitId === visit.id) profile.visit = visit;
  }
  for (const spawn of brood.spawns) {
    const profile = mothers.get(spawn.visitId);
    if (!profile) continue;
    profile.spawns.push(spawn);
    if (spawn.status === "spawned" || spawn.status === "hatched") profile.pending.push(spawn);
  }
  for (const move of brood.movements) profiles.get(move.animalId)?.movements.push(move);
  for (const item of brood.observations) profiles.get(item.animalId)?.observations.push(item);
  return profiles;
}

export function pendingLabel(p: Profile) {
  if (p.visit) return p.visit.spawnId ? "待回缸" : "待產";
  if (p.pending.length) return p.pending[0].status === "spawned" ? "待確認孵化" : "待分苗";
  return "";
}

// Search text is a discovery aid only. It never binds a parent, shell
// label or reused eye tag to an individual.
function searchKey(raw: string) {
  return norm(raw).replaceAll("-", "");
}
export function profileText(p: Profile) {
  return [
    p.animal.tag,
    p.animal.pond,
    p.batch?.name,
    p.batch?.family,
    p.batch?.generation,
    ...p.spawns.flatMap((s) => [s.name, s.family, s.generation, s.father]),
    ...p.observations.flatMap((o) => [o.shellCurrent, o.shellPrevious]),
  ]
    .filter((text): text is string => !!text)
    .map(searchKey)
    .join(" ");
}

export function matches(p: Profile, term: string, indexed?: string) {
  if (!term.trim()) return true;
  const text = indexed ?? profileText(p);
  return term
    .trim()
    .split(/\s+/)
    .every((t) => text.includes(searchKey(t)));
}

export function byTagOrPond(
  rows: Profile[],
  term: string,
  pond?: string,
  sex?: string,
  index?: Map<string, string>,
) {
  const match: Profile[] = [];
  const rest: Profile[] = [];
  const exact = term.trim().normalize("NFKC").toUpperCase();
  for (const row of rows) {
    const a = row.animal;
    if (
      (pond && a.pond !== pond) ||
      (sex && a.sex !== sex) ||
      !matches(row, term, index?.get(a.id))
    )
      continue;
    if (exact && a.tag.normalize("NFKC").toUpperCase() === exact) match.push(row);
    else rest.push(row);
  }
  return [...match, ...rest];
}

export function individualActions(p: Profile): Action[] {
  if (p.animal.retiredAt) return [];
  if (p.visit) {
    return p.visit.spawnId
      ? ["return", "observe", "retire"]
      : ["spawn", "return", "observe", "retire"];
  }
  const canVisit = p.animal.sex === "F" && /^M\d+$/.test(p.animal.pond);
  return canVisit ? ["observe", "visit", "move", "retire"] : ["observe", "move", "retire"];
}

export const formatted = (v: number) => fmt(v, 5);

// Egg counts and fertility may come from different samples. A measured zero
// supersedes the previous value just like any other reading.
export function latestEggs(spawn: BroodSpawn) {
  return {
    eggs: spawn.readings?.find((r) => r.eggs !== undefined)?.eggs ?? spawn.eggs,
    fertilityPct:
      spawn.readings?.find((r) => r.fertilityPct !== undefined)?.fertilityPct ?? spawn.fertilityPct,
  };
}

export interface HistoryItem {
  id: string;
  at: string;
  action: Action;
  title: string;
  detail?: string;
}

export function history(p: Profile) {
  const events: HistoryItem[] = [];
  const push = (
    id: string,
    at: string,
    action: Action,
    title: string,
    ...details: (string | undefined)[]
  ) => {
    events.push({
      id: action + "-" + id,
      at,
      action,
      title,
      detail: details.filter(Boolean).join(" · "),
    });
  };
  const { animal } = p;
  if (animal.retiredAt)
    push(animal.id, animal.retiredAt, "retire", animal.pond + " 移除個體", animal.reason);
  for (const spawn of p.spawns) {
    for (const r of spawn.readings ?? []) {
      push(
        r.id,
        r.at,
        "recordEggs",
        spawn.pond + " 補登卵況",
        r.eggs === undefined ? undefined : formatted(r.eggs) + " 顆",
        r.fertilityPct === undefined ? undefined : "受精率 " + formatted(r.fertilityPct) + "%",
        r.note,
        r.actor,
      );
    }
    if (spawn.endedAt) push(spawn.id, spawn.endedAt, "end", "結束產苗", spawn.reason);
    if (spawn.distributedAt) {
      push(
        spawn.id,
        spawn.distributedAt,
        "distribute",
        "分苗至 " + spawn.allocations.length + " 缸",
        spawn.name,
        spawn.allocations
          .map(({ pond, count }) => pond + " " + formatted(count) + " 尾")
          .join("、"),
      );
    }
    if (spawn.hatchedAt)
      push(
        spawn.id,
        spawn.hatchedAt,
        "hatch",
        "確認孵化",
        spawn.n2 === undefined ? undefined : "N2 " + formatted(spawn.n2) + " 尾",
        spawn.temporaryLocation && "暫置 " + spawn.temporaryLocation,
        spawn.nurseryPrep && "備缸 " + spawn.nurseryPrep,
        spawn.handover && "交班 " + spawn.handover,
      );
  }
  for (const v of p.visits) {
    if (v.returnedAt)
      push(
        v.id,
        v.returnedAt,
        "return",
        v.pond + " → " + v.from,
        v.spawnId ? "產卵後回原缸" : "未產回原缸",
      );
  }
  for (const s of p.spawns) {
    push(
      s.id,
      s.spawnedAt,
      "spawn",
      s.pond + " 產卵",
      s.eggs === undefined ? undefined : formatted(s.eggs) + " 顆",
      s.fertilityPct === undefined ? undefined : "受精率 " + formatted(s.fertilityPct) + "%",
      s.method,
      s.father ? "父系 " + s.father : undefined,
    );
  }
  for (const v of p.visits) push(v.id, v.departedAt, "visit", v.from + " → " + v.pond, "移出待產");
  const movements = new Map(p.movements.map((m) => [m.id, m]));
  const readings = new Map<string, string>();
  for (const r of p.observations) {
    const summary = [
      r.weightG === undefined ? undefined : formatted(r.weightG) + " g",
      r.ovaryStage === undefined ? undefined : "卵巢階段 " + formatted(r.ovaryStage),
      r.stageNotMeasured && "卵巢階段未測",
      r.shellStatus
        ? "殼標" + shellStatusLabels[r.shellStatus]
        : r.shellPrevious || r.shellCurrent || r.shellNote
          ? "殼標紀錄"
          : undefined,
    ]
      .filter(Boolean)
      .join(" · ");
    if (movements.has(r.id)) {
      readings.set(r.id, [summary, r.note].filter(Boolean).join(" · "));
    } else {
      push(
        r.id,
        r.at,
        "observe",
        summary,
        r.pond,
        r.stageNotMeasured && "未測原因 " + r.stageNotMeasured,
        r.shellPrevious && "原殼標 " + r.shellPrevious,
        r.shellCurrent && "本次殼標 " + r.shellCurrent,
        r.shellNote,
        r.note,
        r.actor,
      );
    }
  }
  for (const m of p.movements) {
    push(
      m.id,
      m.at,
      m.from ? "move" : "tag",
      m.from ? m.from + " → " + m.pond : m.pond + " 上眼標",
      m.from ? "個體移缸" : p.batch?.name,
      readings.get(m.id),
      m.actor,
    );
  }
  return events.sort(
    (a, b) => b.at.localeCompare(a.at) || (p.order?.[b.id] ?? 0) - (p.order?.[a.id] ?? 0),
  );
}
