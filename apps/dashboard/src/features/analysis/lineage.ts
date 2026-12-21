import { readableBatch } from "./batchLabel";
import type { Lineage } from "@/api/types";
import { dayCount } from "@/lib/time";

export const modes = [
  { value: "family", label: "家系" },
  { value: "mother", label: "母蝦" },
  { value: "name", label: "批次" },
  { value: "pond", label: "池位" },
] as const;
export type Mode = (typeof modes)[number]["value"];

export function growth(row: Lineage) {
  const first = row.points[0],
    last = row.points.at(-1);
  if (!first || !last) return {};
  const days = dayCount(first.day, last.day);
  return {
    first,
    last,
    days,
    adg: days > 0 ? (last.grams - first.grams) / days : undefined,
    gain: days > 0 && first.grams > 0 ? (last.grams / first.grams - 1) * 100 : undefined,
  };
}

export function groupLineages(rows: Lineage[], mode: Mode, search: string) {
  const q = search.trim().toLowerCase();
  const groups = new Map<string, Lineage[]>();
  for (const r of rows) {
    if (
      q &&
      ![
        r.family,
        r.mother,
        r.pond,
        r.genes,
        r.name,
        readableBatch(r.name),
        readableBatch(r.name).replaceAll("/", "-"),
        r.sourceName,
        r.generation,
      ].some((v) => v?.toLowerCase().includes(q))
    )
      continue;
    const key = r[mode]?.trim() || "未登記";
    const group = groups.get(key) ?? [];
    group.push(r);
    groups.set(key, group);
  }
  for (const group of groups.values())
    group.sort((a, b) => (b.points.at(-1)?.day ?? "").localeCompare(a.points.at(-1)?.day ?? ""));
  return [...groups].sort(
    ([a, x], [b, y]) =>
      Number(a === "未登記") - Number(b === "未登記") ||
      Number(!x[0].points.length) - Number(!y[0].points.length) ||
      a.localeCompare(b, "zh-TW", { numeric: true }),
  );
}

// A historical import has no live batch ID. Only group matching source labels
// within the current site for display. Each pond stay keeps its own readings.
export function batchRows(rows: Lineage[], mode: Mode) {
  const batches = new Map<string, Lineage[]>();
  for (const row of rows) {
    const key =
      mode === "pond" || !row.name.trim()
        ? row.id
        : row.batchId
          ? "batch:" + row.batchId
          : JSON.stringify([
              row.sourceName?.startsWith(row.pond + " · ") ? row.sourceName : row.name,
              row.family,
              row.mother,
              row.generation,
              row.genes,
            ]);
    const items = batches.get(key);
    if (items) items.push(row);
    else batches.set(key, [row]);
  }
  return Array.from(batches, ([key, items]) => ({ key, items }));
}

export type GrowthGroup = {
  key: string;
  title: string;
  kind: string;
  items: Lineage[];
  aggregate: boolean;
  batches?: GrowthGroup[];
};

export function growthGroups(groups: ReturnType<typeof groupLineages>, mode: Mode): GrowthGroup[] {
  return groups.flatMap(([name, items]): GrowthGroup[] => {
    if ((mode === "family" || mode === "mother") && name !== "未登記") {
      const key = mode + "/" + name;
      return [
        {
          key,
          batches: batchRows(items, "name").map((batch) => batchGroup(key, batch)),
          title: name,
          kind: mode === "family" ? "家系" : "母蝦",
          items,
          aggregate: true,
        },
      ];
    }
    // Identical labels can represent different batches. Never pool unassigned families.
    return batchRows(items, mode).map((batch) =>
      mode === "pond"
        ? {
            key: JSON.stringify([mode, name, batch.key]),
            title: name,
            kind: "池位",
            items: batch.items,
            aggregate: false,
          }
        : batchGroup(mode + "/" + name, batch),
    );
  });
}

function batchGroup(parent: string, batch: ReturnType<typeof batchRows>[number]): GrowthGroup {
  return {
    key: JSON.stringify([parent, batch.key]),
    title: batch.items[0].name || "未登記",
    kind: "批次",
    items: batch.items,
    aggregate: true,
  };
}
