import type { Pond } from "@/api/types";
import type { Site } from "@/api/client";
import type { EditorKind } from "@/app/context";

export const stages = ["mature", "spawn", "nursery", "dispatch", "grow", "finish"] as const;
export type Stage = (typeof stages)[number];
export type Scope = Stage | "field";
export const stageLabel: Record<Scope, string> = {
  mature: "催熟",
  spawn: "產卵",
  nursery: "育苗",
  dispatch: "移出",
  grow: "育成",
  finish: "肥育",
  field: "全場",
};
const enabled: Record<Site, readonly Stage[]> = { annan: stages, hualien: ["grow"] };
export const supports = (site: Site, stage: Stage) => enabled[site].includes(stage);

// A stage selects work, not a second set of tables. Dispatch starts from
// nursery ponds. Support ponds (e.g. quarantine, RW) stay in the site view.
const areas: Partial<Record<string, Stage>> = {
  育成後期區: "grow",
  育成前期區: "grow",
  半肥育區: "finish",
  肥育區: "finish",
  預苗區: "nursery",
  催熟區: "mature",
  產卵室: "spawn",
};
export function pondStage(pond: Pick<Pond, "site" | "zone">): Scope {
  return pond.site === "hualien" ? "grow" : (areas[pond.zone] ?? "field");
}
export function inStage(pond: Pond, site: Site, stage: Scope) {
  return (
    pond.site === site &&
    (stage === "field" ||
      (supports(site, stage) && pondStage(pond) === (stage === "dispatch" ? "nursery" : stage)))
  );
}
export function available(p: Pond): EditorKind[] {
  if (p.status === "disabled") return ["lifecycle"];
  if (p.status === "empty" && !p.pendingInventory) return ["stock", "lifecycle"];
  if (p.status === "holding") return ["water", "lifecycle"];
  const choices: EditorKind[] = ["water", "feed", "additive", "sample", "journal", "lab"];
  if (p.site === "annan" && pondStage(p) === "nursery") choices.push("check");
  if (p.status === "active" && p.holdings.length) choices.push("move", "harvest");
  return [...choices, "stock", "lifecycle"];
}

export function pondOnlyEntry(p: Pond, kind: EditorKind) {
  return (
    p.pendingInventory &&
    !p.cycleId &&
    p.status === "empty" &&
    ["water", "feed", "additive", "sample", "check", "journal", "lab"].includes(kind)
  );
}

export const phases = [
  { value: "start", label: "接苗開池" },
  { value: "daily", label: "日常育成" },
  { value: "end", label: "收成清池" },
] as const;
export type Phase = (typeof phases)[number]["value"];
export const actions = {
  water: "水質紀錄",
  feed: "投料量登記",
  additive: "添加劑用量",
  sample: "生長紀錄",
  check: "蝦苗鏡檢",
  journal: "管理措施",
  lab: "送檢與結果",
  stock: "開池放養",
  restock: "追加放養",
  move: "移池與分缸",
  retain: "場內留種",
  send: "跨場送出",
  harvest: "間捕與收成",
  close: "清池封存",
  lifecycle: "池位管理",
  receive: "接苗簽收",
  brood: "眼標與個體觀測",
  spawn: "待產與孵化",
  tag: "上眼標",
  weigh: "個體秤重",
  checklist: "肥育巡檢",
};
export type Action = keyof typeof actions;
export const editorKinds = {
  water: "water",
  feed: "feed",
  additive: "additive",
  sample: "sample",
  check: "check",
  journal: "journal",
  checklist: "journal",
  lab: "lab",
  stock: "stock",
  restock: "stock",
  move: "move",
  retain: "move",
  send: "move",
  harvest: "harvest",
  close: "lifecycle",
  lifecycle: "lifecycle",
} as const satisfies Partial<Record<Action, EditorKind>>;
export type Assignment = keyof typeof editorKinds;
// Daily records most stages have in common. They lead every list in the same
// order, so changing stage leaves them where they were.
export const shared: readonly Action[] = ["water", "feed", "additive", "journal", "lab"];
const growing: Record<Phase, Action[]> = {
  start: ["receive", "stock", "restock"],
  daily: [...shared, "sample"],
  end: ["harvest", "move", "send", "close"],
};
const program: Record<Exclude<Scope, "grow">, Action[]> = {
  mature: [...shared, "brood", "weigh"],
  spawn: ["water", "journal", "lab", "spawn"],
  nursery: [...shared, "check"],
  dispatch: ["retain", "send", "move", "close"],
  finish: [...shared, "sample", "checklist", "tag", "move"],
  field: ["water", "lifecycle"],
};
export function actionsFor(scope: Scope, phase: Phase = "daily") {
  return scope === "grow" ? growing[phase] : program[scope];
}
export function phaseFor(task: Action) {
  return phases.find((p) => growing[p.value].includes(task))?.value ?? "daily";
}
export function validAction(site: Site, scope: string, task: string): boolean {
  if (task === "brood" || task === "spawn")
    return site === "annan" && scope === (task === "brood" ? "mature" : "spawn");
  if (scope === "field" && task === "weigh") return site === "annan";
  if (scope !== "field" && (!stages.includes(scope as Stage) || !supports(site, scope as Stage)))
    return false;
  if (!Object.hasOwn(editorKinds, task) && task !== "weigh" && task !== "tag") return false;
  return actionsFor(scope as Scope, phaseFor(task as Action)).includes(task as Action);
}
export function eligiblePond(p: Pond, task: Assignment) {
  if (task === "stock") return p.status === "empty";
  if (task === "restock") return p.status === "active";
  if (task === "close") return p.status === "active" || p.status === "holding";
  return available(p).includes(editorKinds[task]);
}

export function feedDayKey(site: Site, today: string) {
  return "feed-day/" + site + "/" + today;
}

export function actionLabel(stage: Scope, task: Action) {
  return task === "feed" && stage === "nursery"
    ? "育苗餵食"
    : task === "sample" && stage === "finish"
      ? "抽樣秤重"
      : actions[task];
}

// The journal can cover one pond, a whole stage or the site.
export const stageScope = (stage: Stage) => "stage:" + stage;
export function scopeStage(scope: string) {
  return stages.find((stage) => stageScope(stage) === scope);
}
