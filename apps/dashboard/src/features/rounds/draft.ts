import type { Board, Entry, Pond, RoundItem, Water } from "@/api/types";
import { makeEntry } from "@/lib/farm";
import { localInput, timestamp } from "@/lib/time";

export type Mode = "water" | "feed";
export const modeLabels: Record<Mode, string> = { water: "水質", feed: "每日投餵" };
type Measurement = Exclude<keyof Water, "kind" | "color">;
export type Cell = Measurement | "color" | "code" | "offered" | "stopped";
export const labels: Record<Cell, [label: string, unit?: string]> = {
  temperature: ["水溫", "°C"],
  ph: ["pH"],
  oxygen: ["溶氧", "mg/L"],
  salinity: ["鹽度", "ppt"],
  kh: ["總鹼度", "mg/L CaCO₃"],
  tan: ["總氨氮", "ppm"],
  nitrite: ["NO₂⁻", "ppm"],
  calcium: ["鈣離子", "mg/L"],
  phMin: ["pH 下限"],
  phMax: ["pH 上限"],
  vibrio: ["弧菌數", "CFU/mL"],
  tbc: ["總生菌", "CFU/mL"],
  color: ["水色"],
  code: ["料號"],
  offered: ["實投量", "g"],
  stopped: ["停餌"],
};
const laboratory: Cell[] = ["vibrio", "tbc", "color"];
export const groups: Record<Pond["site"], Cell[][]> = {
  annan: [
    ["temperature", "ph", "oxygen", "salinity", "kh"],
    ["tan", "nitrite", "calcium", "phMin", "phMax"],
    laboratory,
  ],
  hualien: [
    ["ph", "kh", "salinity", "tan", "nitrite"],
    ["temperature", "oxygen", "calcium", "phMin", "phMax"],
    laboratory,
  ],
};
export const feedCells: Cell[] = ["code", "offered", "stopped"];
type Values = Partial<Record<Cell, string>>;
export type DraftRow = { entry: Entry; values: Values; sampleAt?: string };
export type Draft = { when: string; kind: Water["kind"]; rows: Record<string, DraftRow> };

export function eligible(p: Pond, mode: Mode) {
  if (!p.cycleId) return false;
  return mode === "water"
    ? p.status === "active" || p.status === "holding"
    : p.site === "hualien" && p.status === "active";
}

export function removeRow(draft: Draft, code: string): Draft {
  const rows = { ...draft.rows };
  delete rows[code];
  return { ...draft, rows };
}

// Freeze the identity and version at first edit. A refetch must never silently
// rebase a saved draft onto a new cycle or a newer pond version.
export function editCell(draft: Draft, pond: Pond, key: Cell, value: string): Draft {
  const row = draft.rows[pond.code];
  const values = { ...row?.values, [key]: value };
  if (!value.trim()) delete values[key];
  if (!Object.keys(values).length) return removeRow(draft, pond.code);
  const entry = row?.entry ?? makeEntry(pond, timestamp(draft.when));
  const next: DraftRow = { entry, values };
  if (key !== "code" && row?.sampleAt) next.sampleAt = row.sampleAt;
  return { ...draft, rows: { ...draft.rows, [pond.code]: next } };
}

export function lockedReason(row: DraftRow, pond: Pond | undefined, mode: Mode) {
  if (
    !pond ||
    pond.site !== row.entry.site ||
    pond.code !== row.entry.pond ||
    !eligible(pond, mode) ||
    pond.cycleId !== row.entry.cycleId
  )
    return "池期或狀態已變更，請清除此列後重新登記";
  if (pond.version !== row.entry.version) return "池況已有更新，請核對最新紀錄並重填此列";
}

export function reported(pond: Pond, when: string, boardTime: string) {
  return pond.todayFeeds > 0 && localInput(new Date(boardTime)).slice(0, 10) === when.slice(0, 10);
}

function decimal(raw: string, max = Number.MAX_VALUE) {
  const text = raw.trim().normalize("NFKC");
  const value = Number(text);
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) || !Number.isFinite(value) || value > max) return;
  return value;
}

type Problem = { error: string; cell?: Cell };
type Parsed = { item: RoundItem } | Problem;

function parseFeed(entry: Entry, values: Values): Parsed {
  const code = values.code?.trim();
  if (values.stopped) {
    if (code || values.offered) return { error: "停餌時請清空料號和實投量" };
    return { item: { entry, feed: { mode: "daily", stopped: true } } };
  }
  if (!code || Array.from(code).length > 80)
    return { error: "請填寫 80 字以內的料號", cell: "code" };
  if (/[+,、，＋]/.test(code))
    return { error: "混料請改用單池投餵紀錄，分別填寫各料號", cell: "code" };
  const offered = decimal(values.offered ?? "", Number.MAX_VALUE / 1000);
  if (offered === undefined) return { error: "請填寫實投克數，最低為 0", cell: "offered" };
  return { item: { entry, feed: { mode: "daily", lines: [{ code, unit: "g", offered }] } } };
}

function parseWater(entry: Entry, values: Values, kind: Water["kind"]): Parsed {
  const water: Water = { kind };
  for (const [key, raw] of Object.entries(values) as [Cell, string][]) {
    if (key === "code" || key === "offered" || key === "stopped")
      return { error: "水質與投餵請分開登記" };
    if (key === "color") {
      if (Array.from(raw.trim()).length > 80) return { error: "水色描述最多 80 字", cell: key };
      if (raw.trim()) water.color = raw.trim();
      continue;
    }
    const max = key === "temperature" ? 60 : key.startsWith("ph") ? 14 : undefined;
    const value = decimal(raw, max);
    if (value === undefined)
      return {
        error: labels[key][0] + (max ? " 須介於 0 與 " + max : " 請填 0 或正數"),
        cell: key,
      };
    water[key] = value;
  }
  if (Object.keys(water).length === 1) return { error: "請填寫至少一項水質數據或水色" };
  if (water.phMin !== undefined || water.phMax !== undefined) {
    if (water.ph !== undefined) return { error: "pH 請擇一填寫單值或上下限", cell: "ph" };
    if (water.phMin === undefined) return { error: "請補上 pH 下限", cell: "phMin" };
    if (water.phMax === undefined) return { error: "請補上 pH 上限", cell: "phMax" };
    if (water.phMin > water.phMax) return { error: "pH 下限不可高於上限", cell: "phMin" };
  }
  return { item: { entry, water } };
}

export function describeRow(values: Partial<Record<Cell, string | number>>): string {
  return (Object.keys(labels) as Cell[])
    .flatMap((key) => {
      const text = values[key]?.toString().trim();
      if (!text) return [];
      const [label, unit] = labels[key];
      return [key === "stopped" ? "本日停餌" : label + " " + text + (unit ? " " + unit : "")];
    })
    .join(" · ");
}

export type ReviewRow = { code: string; summary: string; problem?: Problem; locked: boolean };
export function reviewRound(
  board: Board,
  site: Pond["site"],
  mode: Mode,
  draft: Draft,
  now = localInput(),
  dailyEntries?: ReadonlySet<string>,
) {
  const at = timestamp(draft.when);
  const instant = new Date(at);
  let error = "";
  if (
    !Number.isFinite(instant.getTime()) ||
    localInput(instant) !== draft.when ||
    draft.when < "1900" ||
    draft.when > now
  )
    error = "請核對巡池時間，不可預填未發生的作業";
  const ponds = new Map(board.ponds.filter((p) => p.site === site).map((p) => [p.code, p]));
  const rows: ReviewRow[] = [];
  const items: RoundItem[] = [];
  for (const row of Object.values(draft.rows)) {
    const code = row.entry.pond;
    const pond = ponds.get(code);
    const lock = lockedReason(row, pond, mode);
    const duplicate =
      mode === "feed" &&
      !!pond &&
      (dailyEntries?.has(code) || reported(pond, draft.when, board.now));
    const entry = { ...row.entry, at };
    let result: Parsed;
    if (lock) result = { error: lock };
    else if (pond?.openedAt && instant.getTime() < Date.parse(pond.openedAt))
      result = { error: "本次巡池早於本期開養時間" };
    else if (duplicate) result = { error: "本日已登記，請到單池紀錄更正" };
    else
      result =
        mode === "water" ? parseWater(entry, row.values, draft.kind) : parseFeed(entry, row.values);
    rows.push({
      code,
      summary: describeRow(row.values),
      problem: "error" in result ? result : undefined,
      locked: !!lock || duplicate,
    });
    if ("item" in result) items.push(result.item);
  }
  if (rows.length > 92) error = "每次最多登記 92 池，請分批處理";
  if (!rows.length) error = "請先填寫至少一池";
  // Explicitly withhold the entire payload when even one hidden row is invalid.
  return { rows, error, items: !error && items.length === rows.length ? items : [] };
}
