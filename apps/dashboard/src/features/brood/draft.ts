import type { Board, BroodCommand, BroodSpawn, Entry, Holding, Pond } from "@/api/types";
import { holdingKey as groupKey } from "@/lib/farm";
import { localInput, timestamp } from "@/lib/time";
import { individualActions, type Action, type Profile } from "./records";

export function availablePonds(board: Board) {
  return board.ponds.filter(
    (p) => p.site === "annan" && p.status !== "disabled" && p.status !== "holding",
  );
}

// A bucket can be closed and reused within one second. Only the original
// cycle id identifies the spawn independently of the current occupant.
export function archivedSpawn(source?: Pond, spawn?: BroodSpawn) {
  if (!source || !spawn?.cycleId || source.code !== spawn.pond || source.site !== "annan")
    return false;
  return source.cycleId
    ? source.cycleId !== spawn.cycleId
    : source.status === "disabled" || source.status === "empty";
}

export function tagSources(board: Board) {
  const priority = (pond: Pond) =>
    pond.code.startsWith("MT") ? 0 : pond.code.startsWith("M") ? 1 : 2;
  return availablePonds(board)
    .filter(
      (p) =>
        p.status === "active" && !p.code.startsWith("SP") && p.holdings.some((g) => g.count > 0),
    )
    .sort((a, b) => priority(a) - priority(b));
}

export function destinations(board: Board, action: Action, source: string) {
  return availablePonds(board).filter((pond) => {
    if (pond.code === source) return false;
    if (action === "move") return pond.code.startsWith("M");
    if (action === "visit")
      return pond.code.startsWith("SP") && !pond.tagged && !pond.holdings.length;
    if (action === "distribute") return pond.code.startsWith("LR");
    return false;
  });
}

export const groupSex = (group?: Holding) =>
  group?.sex === "female" ? "F" : group?.sex === "male" ? "M" : "";

export type AllocationInput = { id: string; pond: string; count: string };
export const allocationInput = (): AllocationInput => ({
  id: crypto.randomUUID(),
  pond: "",
  count: "",
});

export function snapshotVersions(board: Board) {
  return Object.fromEntries(
    board.ponds.filter((p) => p.site === "annan").map((p) => [p.code, p.version]),
  );
}

export function startDraft(
  board: Board,
  action: Action,
  profile?: Profile,
  spawn?: BroodSpawn,
  sourceCode?: string,
) {
  const tagPool = action === "tag" ? tagSources(board) : [];
  const source = sourceCode
    ? tagPool.find((p) => p.code === sourceCode)
    : tagPool.length === 1
      ? tagPool[0]
      : undefined;
  const group = source?.holdings.length === 1 ? source.holdings[0] : undefined;
  return {
    id: crypto.randomUUID(),
    action,
    dirty: false,
    animalId: profile?.animal.id,
    spawnId: spawn?.id,
    versions: snapshotVersions(board),
    at: localInput(),
    pond: spawn?.pond ?? profile?.animal.pond ?? source?.code ?? "",
    group: group ? groupKey(group) : "",
    tag: profile?.animal.tag ?? "",
    sex: profile?.animal.sex ?? groupSex(group),
    to: action === "return" ? (profile?.visit?.from ?? "") : "",
    weightG: "",
    ovaryStage: "",
    stageNotMeasured: "",
    shellStatus: undefined as BroodCommand["shellStatus"],
    shellPrevious: "",
    shellCurrent: "",
    shellNote: "",
    eggs: "",
    fertilityPct: "",
    method: "",
    father: "",
    n2: "",
    temporaryLocation: "",
    nurseryPrep: "",
    handover: "",
    n5: "",
    family: "",
    generation: "",
    name: "",
    allocations: action === "distribute" ? [allocationInput()] : [],
    reason: "",
    note: "",
  };
}
export type Draft = ReturnType<typeof startDraft>;

export function changedPonds(d: Draft, board: Board) {
  const current = snapshotVersions(board);
  const codes = [d.pond, d.to, ...d.allocations.map((a) => a.pond)];
  return [...new Set(codes.filter((code) => code && d.versions[code] !== current[code]))];
}

export function offspringName(spawn?: BroodSpawn) {
  return spawn ? spawn.tag + "_" + spawn.spawnedAt.slice(0, 10).replaceAll("-", "") : "";
}

function readNumber(
  input: string,
  label: string,
  minimum = 0,
  maximum = 1_000_000_000,
  whole = false,
) {
  if (!input.trim()) return undefined;
  const number = Number(input);
  if (
    !Number.isFinite(number) ||
    number < minimum ||
    number > maximum ||
    (whole && !Number.isInteger(number))
  ) {
    throw new Error("請核對" + label);
  }
  return number;
}

function positiveCount(input: string, label: string) {
  const n = readNumber(input, label, 1, 1_000_000_000, true);
  if (n === undefined) throw new Error("請填寫" + label);
  return n;
}

function required(input: string, label: string) {
  const text = input.trim();
  if (!text) throw new Error("請填寫" + label);
  return text;
}

function linkTarget(d: Draft, board: Board, code: string) {
  const target = destinations(board, d.action, d.pond).find((p) => p.code === code);
  if (!target) throw new Error("請重新選擇可移入的池缸");
  return target.version;
}

// A retry keeps its event ID. Revalidation is explicit when a board refresh
// changed the source or destination while this dialog was closed.
export function buildRequest(
  d: Draft,
  board: Board,
  profile?: Profile,
): { entry: Entry; data: BroodCommand } {
  if (changedPonds(d, board).length) throw new Error("缸況已更新，請先重新核對");
  const source = board.ponds.find((p) => p.site === "annan" && p.code === d.pond);
  const followup = ["recordEggs", "hatch", "end", "distribute"].includes(d.action);
  if (followup !== !!d.spawnId) throw new Error("請核對作業與原產卵紀錄");
  const spawn = followup ? profile?.pending.find((s) => s.id === d.spawnId) : undefined;
  if (
    !source ||
    ((source.status === "disabled" || source.status === "holding") && !archivedSpawn(source, spawn))
  ) {
    throw new Error("請選擇可登記的來源缸");
  }
  const entry: Entry = {
    site: "annan",
    id: d.id,
    pond: d.pond,
    version: source.version,
    cycleId: source.cycleId,
    at: timestamp(required(d.at, "作業時間")),
    note: d.note.trim() || undefined,
  };
  const data: BroodCommand = { action: d.action };
  if (d.action === "tag") {
    const group = source.holdings.find((g) => groupKey(g) === d.group && g.count > 0);
    if (!group) throw new Error("請選擇仍有未標記個體的批次");
    if ((d.sex !== "F" && d.sex !== "M") || (groupSex(group) && groupSex(group) !== d.sex))
      throw new Error("請核對性別");
    entry.batchId = group.batchId;
    entry.sex = group.sex;
    data.tag = required(d.tag, "眼標").toUpperCase();
    data.sex = d.sex;
  } else {
    if (!profile || profile.animal.id !== d.animalId)
      throw new Error("個體資料已更新，請重新選擇眼標");
    const { animal } = profile;
    if (followup) {
      if (
        !spawn ||
        spawn.pond !== d.pond ||
        (d.action === "hatch" && spawn.status !== "spawned") ||
        (d.action === "distribute" && spawn.status !== "hatched")
      )
        throw new Error("這筆產苗紀錄已更新，請重新選擇作業");
      data.spawnId = spawn.id;
    } else if (!individualActions(profile).includes(d.action) || animal.pond !== d.pond) {
      throw new Error("個體狀態已更新，請回到眼標重新選擇作業");
    }
    entry.batchId = animal.batchId;
    data.tag = animal.tag;
  }

  if (
    d.action === "tag" ||
    d.action === "observe" ||
    d.action === "move" ||
    d.action === "retire"
  ) {
    data.weightG = readNumber(d.weightG, "個體體重", Number.MIN_VALUE);
    if (d.sex === "F") data.ovaryStage = readNumber(d.ovaryStage, "卵巢階段");
    if (data.weightG !== undefined || data.ovaryStage !== undefined) data.note = entry.note;
  }

  switch (d.action) {
    case "observe":
      if (d.sex === "F") data.stageNotMeasured = d.stageNotMeasured.trim() || undefined;
      if (data.stageNotMeasured && data.ovaryStage !== undefined)
        throw new Error("卵巢階段實測值與未測原因請擇一登記");
      data.shellStatus = d.shellStatus;
      data.shellPrevious = d.shellPrevious.trim() || undefined;
      data.shellCurrent = d.shellCurrent.trim() || undefined;
      data.shellNote = d.shellNote.trim() || undefined;
      if (
        data.weightG === undefined &&
        data.ovaryStage === undefined &&
        !data.stageNotMeasured &&
        !data.shellStatus &&
        !data.shellPrevious &&
        !data.shellCurrent &&
        !data.shellNote
      )
        throw new Error("請登記觀測值、未測原因或殼標資料");
      break;
    case "move":
    case "visit":
      data.to = d.to;
      data.toVersion = linkTarget(d, board, d.to);
      break;
    case "return":
      if (profile?.visit?.from !== d.to || !availablePonds(board).some((p) => p.code === d.to))
        throw new Error("原催熟缸目前無法接收");
      data.to = d.to;
      data.toVersion = d.versions[d.to];
      break;
    case "spawn":
    case "recordEggs":
      data.eggs = readNumber(d.eggs, "卵數", 0, 1_000_000_000, true);
      data.fertilityPct = readNumber(d.fertilityPct, "受精率", 0, 100);
      if (d.action === "spawn") {
        data.father = d.father.trim() || undefined;
        data.method = d.method.trim() || undefined;
      } else if (data.eggs === undefined && data.fertilityPct === undefined) {
        throw new Error("請填寫卵數或受精率");
      }
      break;
    case "hatch":
      data.n2 = positiveCount(d.n2, "N2 估計尾數");
      data.temporaryLocation = d.temporaryLocation.trim() || undefined;
      data.nurseryPrep = d.nurseryPrep.trim() || undefined;
      data.handover = d.handover.trim() || undefined;
      break;
    case "retire":
    case "end":
      data.reason = required(d.reason, "原因");
      break;
    case "distribute": {
      data.n5 = positiveCount(d.n5, "N5 總尾數");
      data.family = required(d.family, "子代家系");
      data.generation = required(d.generation, "子代代數");
      data.name = d.name.trim() || undefined;
      const seen = new Set<string>();
      data.allocations = d.allocations.map(({ pond, count }) => {
        if (seen.has(pond)) throw new Error("同一育苗缸請合併填寫");
        seen.add(pond);
        return {
          pond,
          count: positiveCount(count, "分配尾數"),
          version: linkTarget(d, board, pond),
        };
      });
      if (data.allocations.reduce((sum, allocation) => sum + allocation.count, 0) !== data.n5)
        throw new Error("分配尾數合計須等於 N5 總尾數");
      break;
    }
  }
  return { entry, data };
}
