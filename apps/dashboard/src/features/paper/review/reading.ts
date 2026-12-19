import type { PaperForm, PaperRow, PaperReading, PaperSubmit, Pond } from "@/api/types";
import { localInput, timestamp } from "@/lib/time";
import { layout } from "../form/layout";
import type { PageScan, Values, Field, FieldKey, ReadingKey, Kind } from "../schema";

export type ReviewRow = {
  values: Values;
  version: number;
  note: string;
  chosen: boolean;
};
export type Draft = { time: Values; rows: ReviewRow[]; confirmed: boolean };
export type Page = {
  key: string;
  source: string;
  form: PaperForm;
  scan?: PageScan;
  draft: Draft;
  posted?: number;
};
export function filled(values: Values) {
  return Object.values(values).some((guess) => guess.uncertain || !!guess.value);
}
export function uncertain(values: Values) {
  return Object.values(values).some((guess) => guess.uncertain);
}
export function newDraft(form: PaperForm, ponds: readonly Pond[], scan?: PageScan): Draft {
  if (
    scan &&
    (scan.id !== form.id ||
      scan.kind !== form.kind ||
      scan.rowCount !== form.rows.length ||
      scan.rows.length !== form.rows.length)
  )
    throw new Error("辨識碼、表單類型或列數與原單不符，請核對單號。");
  return {
    time: scan?.time ?? {},
    confirmed: false,
    rows: form.rows.map((row, i) => {
      const pond = ponds.find((p) => p.site === form.site && p.code === row.pond);
      const values = scan?.rows[i] ?? {};
      return {
        version: pond?.version ?? -1,
        values,
        note: "",
        chosen: !row.entryId && filled(values),
      };
    }),
  };
}
export function status(form: PaperForm, row: PaperRow) {
  if (row.entryId) return "已入帳";
  return form.at ? "待補登" : "未入帳";
}

export function actualDay(date: string, overnight: boolean) {
  if (!overnight) return date;
  return new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10);
}
export function readTime(form: PaperForm, time: Values) {
  if (form.at) return form.at;
  const hour = time.hour?.value ?? "",
    minute = time.minute?.value ?? "";
  if (uncertain(time) || !/^([01]?\d|2[0-3])$/.test(hour) || !/^([0-5]?\d)$/.test(minute)) return;
  const overnight = time.overnight?.value === "yes";
  if (overnight && (form.site !== "annan" || form.kind !== "feed")) return;
  return timestamp(
    actualDay(form.date, overnight) + "T" + hour.padStart(2, "0") + ":" + minute.padStart(2, "0"),
  );
}
export function storedTime(form: PaperForm) {
  if (!form.at) return;
  const at = localInput(new Date(form.at));
  return {
    hour: at.slice(11, 13),
    minute: at.slice(14, 16),
    overnight: at.slice(0, 10) !== form.date,
  };
}

function measurement(key: FieldKey): key is ReadingKey {
  return key !== "hour" && key !== "minute" && key !== "overnight";
}
export function entryValue(row: PaperRow, key: FieldKey) {
  if (!measurement(key)) return "";
  const value = row.reading?.[key];
  if (typeof value === "boolean") return value ? "yes" : "";
  return value === undefined ? "" : String(value);
}
export function differs(row: PaperRow, values: Values, fields: Field[]) {
  if (!row.reading) return false;
  return fields.some((f) => {
    const input = values[f.key];
    if (input?.uncertain) return true;
    if (!input?.value) return false;
    const recorded = entryValue(row, f.key);
    return f.type === "number"
      ? recorded === "" || Number(input.value) !== Number(recorded)
      : input.value !== recorded;
  });
}

const counts = new Set<FieldKey>(["count", "femaleCount", "maleCount", "deaths", "molts"]);
function reading(kind: Kind, index: number, row: ReviewRow): PaperReading | string {
  const result: PaperReading = { index, version: row.version };
  if (uncertain(row.values)) return "請確認有標記的欄位，未測請點「留白」";
  if (row.note.trim()) result.note = row.note.trim();
  let hasValue = false;
  for (const field of layout(kind).rows[index].fields) {
    const { key, label } = field;
    const value = row.values[key]?.value.trim();
    if (!value || !measurement(key)) continue;
    hasValue = true;
    if (key === "stopped") {
      if (value !== "yes") return "請重新核對停餌";
      result.stopped = true;
    } else if (key === "residualM" || key === "residualK") {
      if (value !== "yes" && value !== "no") return "請核對殘餌";
      result[key] = value;
    } else {
      if (!/^\d+(?:\.\d+)?$/.test(value)) return label + "需填入非負數字";
      const n = Number(value);
      if (!Number.isFinite(n)) return label + "超出範圍";
      if (counts.has(key) && (!Number.isInteger(n) || n > 1e9)) return label + "需填入合理的整數";
      if (key === "temperature" && n > 60) return "水溫需在 0 到 60 °C 之間";
      if (key === "ph" && n > 14) return "pH 需在 0 到 14 之間";
      if (key === "weightG" && n <= 0) return "個體體重需大於 0 g";
      result[key] = n;
    }
  }
  if (!hasValue && !(kind === "checklist" && result.note)) return "請填寫觀測值，或取消選取此列";
  if (result.stopped && result.offeredG !== undefined && result.offeredG !== 0)
    return "停餌與實投量不符";
  const { count, femaleCount, maleCount } = result;
  if (count !== undefined) {
    if ((femaleCount ?? 0) > count || (maleCount ?? 0) > count) return "公蝦或母蝦數超過總隻數";
    if (femaleCount !== undefined && maleCount !== undefined && count !== femaleCount + maleCount)
      return "公母隻數加總與總隻數不符";
  }
  return result;
}
export function review(form: PaperForm, draft: Draft, ponds: readonly Pond[], now = Date.now()) {
  const rows: PaperReading[] = [];
  const issues = new Map<number, string>();
  let changed = false,
    chosen = 0;
  form.rows.forEach((target, index) => {
    const row = draft.rows[index];
    if (!row.chosen || target.entryId) return;
    chosen++;
    const pond = ponds.find((p) => p.site === form.site && p.code === target.pond);
    if (!pond || target.cycleId !== pond.cycleId) {
      issues.set(index, "原池期已改變，請查閱原單，不能帶入新池期");
    } else if (row.version !== pond.version) {
      changed = true;
      issues.set(index, "核對期間池況已更新，請重新核對版本");
    } else {
      const value = reading(form.kind, index, row);
      if (typeof value === "string") issues.set(index, value);
      else rows.push(value);
    }
  });
  const at = readTime(form, draft.time);
  const timeError = !at
    ? "請核對現場時間及跨夜註記"
    : Date.parse(at) > now
      ? "觀測時間不可晚於現在"
      : "";
  const body: PaperSubmit | undefined =
    at && !timeError && rows.length && !issues.size && draft.confirmed
      ? { at, confirmed: true, rows }
      : undefined;
  return { issues, timeError, body, changed, chosen };
}
