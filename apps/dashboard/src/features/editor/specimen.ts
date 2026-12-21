import { fmt } from "@/lib/farm";
import type { Draft, Fields } from "./draft";

export function sampleReadings(fields: Fields) {
  const sample = fields.sampleCount?.trim() ? Number(fields.sampleCount) : undefined;
  const counts = [
    { key: "dead", label: "死亡" },
    { key: "deformed", label: "畸形" },
  ];
  return counts.flatMap(({ key, label }) => {
    if (!fields[key]?.trim()) return [];
    const value = Number(fields[key]);
    const exceeds = sample !== undefined && value > sample;
    const percent =
      sample && sample > 0 && !exceeds ? fmt((value / sample) * 100, 2) + "%" : undefined;
    return [{ key, label, exceeds, percent }];
  });
}

export function stageSummary(stages: Draft["stages"]) {
  const seen = new Set<string>();
  let total: number | undefined;
  let problem = "";
  for (const row of stages) {
    const code = row.stage?.trim().toUpperCase();
    if (!code && !row.percent?.trim()) continue;
    if (!code) problem ||= "請填寫比例對應的階段";
    else if (!/^(N|Z|M|PL)[0-9]{0,4}$/.test(code)) problem ||= "請核對階段代號";
    else if (seen.has(code)) problem ||= code + " 重複登記";
    if (code) seen.add(code);
    if (row.percent?.trim()) {
      const value = Number(row.percent);
      if (!Number.isFinite(value) || value < 0) problem ||= "請核對階段比例";
      else total = (total ?? 0) + value;
    }
  }
  if (total !== undefined && total > 100 + 1e-9) problem ||= "階段比例合計超過 100%";
  return { total, problem };
}
