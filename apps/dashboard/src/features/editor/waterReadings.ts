import type { Fields } from "./draft";
import { numberValue, text } from "./commands/values";
export const readings = {
  temperature: "水溫 °C",
  ph: "酸鹼值 pH",
  oxygen: "溶氧 mg/L",
  salinity: "鹽度 ppt",
  kh: "總鹼度 mg/L CaCO₃",
  tan: "總氨氮 TAN ppm",
  nitrite: "亞硝酸 NO₂⁻ ppm",
  vibrio: "弧菌數 CFU/mL",
  tbc: "總生菌數 CFU/mL",
  calcium: "鈣離子 mg/L",
  phMin: "pH 下限",
  phMax: "pH 上限",
};
export function phMode(fields: Fields) {
  if (fields.phMode === "single" || fields.phMode === "range") return fields.phMode;
  return fields.phMin || fields.phMax ? "range" : "single";
}

export function waterReadings(fields: Fields) {
  const mode = phMode(fields);
  const hasRange = !!(fields.phMin || fields.phMax);
  if (!fields.phMode && hasRange && fields.ph) throw new Error("請擇一填寫 pH 單值或範圍");
  // Both editors keep their drafts when switching. Never silently omit
  // a reading if the replacement has not yet been filled in.
  if (mode === "single" && hasRange && !fields.ph) throw new Error("請填寫 pH 單值，或切回範圍");
  if (mode === "range" && fields.ph && !hasRange) throw new Error("請填寫 pH 範圍，或切回單值");
  const data: Record<string, number> = {};
  for (const key of Object.keys(readings)) {
    if (mode === "range" ? key === "ph" : key === "phMin" || key === "phMax") continue;
    const value = numberValue(fields[key]);
    if (value === undefined) continue;
    if (key === "temperature" && value > 60) throw new Error("水溫須介於 0 與 60 °C");
    if (key.startsWith("ph") && value > 14) throw new Error("pH 須介於 0 與 14");
    data[key] = value;
  }
  if (mode === "range" && hasRange) {
    if (data.phMin === undefined || data.phMax === undefined) throw new Error("請填寫 pH 上下限");
    if (data.phMin > data.phMax) throw new Error("pH 下限不能高於上限");
  }
  if (!Object.keys(data).length && !text(fields, "color"))
    throw new Error("請填寫至少一項水質數據或水色");
  return data;
}
