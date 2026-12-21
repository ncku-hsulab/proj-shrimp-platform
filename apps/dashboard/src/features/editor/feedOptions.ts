import type { Material, SourceRecord, Event } from "@/api/types";
import { isAdditive, sameCode } from "../materials/catalog";
import type { Fields } from "./draft";
import { hasAmounts } from "./quantity";

export type FeedOption = Pick<Material, "code" | "name" | "category" | "unit" | "visual"> & {
  material?: Material;
  source?: string;
};

export function feedOptions(known: Material[], rows: SourceRecord[], previous: Event[] = []) {
  const result: FeedOption[] = known
    .filter((m) => m.active && !isAdditive(m))
    .map((material) => ({ ...material, material }));
  // Newest first, so the shelf opens with what this pond was last given.
  const used: string[] = [];
  function add(
    code: string,
    category: Material["category"],
    source: string,
    unit: Material["unit"] = "g",
  ) {
    if (code) used.push(code);
    if (
      !code ||
      code.length > 80 ||
      known.some((m) => sameCode(m.code, code) || sameCode(m.name, code)) ||
      result.some((m) => sameCode(m.code, code))
    )
      return;
    result.push({
      code,
      name: code,
      category,
      source: source.startsWith("曾用") ? source : "原表 · " + source,
      unit,
    });
  }
  for (const e of previous) {
    for (const l of e.data.observation?.feed?.lines ?? []) {
      if (l.material) used.push(l.code);
      else add(l.code, "feed", "曾用 · " + e.at.slice(0, 10), l.unit);
    }
  }
  for (const row of rows.toSorted((a, b) => b.day.localeCompare(a.day))) {
    if (row.kind === "月料號") {
      for (const code of (row.fields["月料號"] ?? "").split("+"))
        if (/^(粉|\d+)$/.test(code.trim())) add(code.trim(), "feed", row.day);
      continue;
    }
    for (const [label, value] of Object.entries(row.fields)) {
      if (!label.endsWith(" 餌料")) continue;
      const name = value.trim();
      if (row.kind === "催熟生殘餌" && row.fields[label.replace("餌料", "投餌（g）")] !== undefined)
        add(name, "fresh", row.day);
      if (
        row.kind !== "蝦苗餵食" ||
        /ppm/i.test(row.fields[label.replace("餌料", "數量（原表）")] ?? "")
      )
        continue;
      for (const code of name.split(/[,、，]/).map((v) => v.trim())) {
        if (["豐年蝦", "藻"].includes(code)) add(code, "live", row.day);
        if (/^(飼料|Mix)\s*#\d+$/i.test(code)) add(code, "feed", row.day);
      }
    }
  }
  const rank = new Map<FeedOption, number>();
  for (const item of result) {
    const at = used.findIndex((code) => sameCode(code, item.code) || sameCode(code, item.name));
    rank.set(item, at < 0 ? Infinity : at);
  }
  return result.toSorted((a, b) => {
    const [x, y] = [rank.get(a) ?? Infinity, rank.get(b) ?? Infinity];
    return x === y ? 0 : x - y;
  });
}

export function portionPatch(item: FeedOption): Fields {
  return {
    code: item.code,
    materialId: item.material?.id ?? "",
    materialVersion: item.material ? String(item.material.version) : "",
    unit: item.unit,
    manual: "true",
    sampleDay: "",
    sampleAt: "",
  };
}

export function chosenLines(lines: Fields[]) {
  return lines.filter((row) => row.code.trim() || hasAmounts(row));
}
export function feedIssue(lines: Fields[], stopped: boolean) {
  if (!lines.length && !stopped) return "請選擇餌料，或確認停餌。";
  for (const row of lines) {
    if (!row.code.trim()) return "有用量尚未指定餌料，請選擇品項。";
    if (!stopped && !hasAmounts(row)) return row.code + " 尚未填寫實投量、原訂量或殘餌紀錄。";
    if (
      stopped &&
      (Number(row.offered) > 0 || Number(row.residual) > 0 || row.residualSeen === "true")
    )
      return "停餌時，實投量和殘餌須留空或填零。";
  }
  return "";
}
