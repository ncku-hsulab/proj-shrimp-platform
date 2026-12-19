import type { Water } from "@/api/types";
import { fmt } from "./farm";
export function formatPH(data?: Water) {
  if (data?.phMin !== undefined && data.phMax !== undefined)
    return fmt(data.phMin, 3) + "–" + fmt(data.phMax, 3);
  return fmt(data?.ph, 3);
}

export function latestReadings(rows: readonly { at: string; data: Water }[]) {
  const temp = rows.findLast((r) => r.data.temperature !== undefined);
  const oxygen = rows.findLast((r) => r.data.oxygen !== undefined);
  const ph = rows.findLast((r) => r.data.ph !== undefined || r.data.phMin !== undefined);
  return [
    { name: "水溫", unit: "°C", value: fmt(temp?.data.temperature, 2), at: temp?.at },
    { name: "溶氧", unit: "mg/L", value: fmt(oxygen?.data.oxygen, 3), at: oxygen?.at },
    { name: "酸鹼值", unit: "pH", value: formatPH(ph?.data), at: ph?.at },
  ];
}
