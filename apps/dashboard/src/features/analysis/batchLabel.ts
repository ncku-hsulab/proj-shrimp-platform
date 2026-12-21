import type { Lineage } from "@/api/types";

// Only split the documented code_YYYYMMDD convention. The original label
// stays intact for search, grouping and handoff matching.
export function batchLabel(name: string): { code: string; birth?: string } {
  const parts = /^([^_]+)_(\d{4})(\d{2})(\d{2})(\(.*\))?$/.exec(name.trim());
  if (!parts) return { code: name };
  const [, tag, y, m, d, suffix = ""] = parts;
  const birth = [y, m, d].join("-");
  const date = new Date(birth);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== birth)
    return { code: name };
  return { code: tag + suffix, birth };
}

export function readableBatch(name: string) {
  const { code, birth } = batchLabel(name);
  return birth ? code + " · 出生 " + birth.replaceAll("-", "/") : name;
}

// Live spawn codes can carry the laying date. Only a recorded hatch
// establishes day zero there. Hualien's archive keeps the source code in mother.
export function batchIdentity(
  row: Pick<Lineage, "batchId" | "name" | "mother" | "sourceName" | "hatchedDay">,
) {
  if (row.hatchedDay || row.batchId)
    return { code: row.name, birth: row.hatchedDay, source: "孵化紀錄" };
  const own = batchLabel(row.name);
  if (own.birth) return { ...own, source: "原表批次碼" };
  const origin =
    row.sourceName && / (放苗|起測)$/.test(row.name) ? batchLabel(row.mother) : undefined;
  return { code: row.name, birth: origin?.birth, source: "原表來源批次碼" };
}
export function lineageLabel(row: Parameters<typeof batchIdentity>[0]) {
  const { code, birth } = batchIdentity(row);
  return birth ? code + " · 出生 " + birth.replaceAll("-", "/") : code;
}
