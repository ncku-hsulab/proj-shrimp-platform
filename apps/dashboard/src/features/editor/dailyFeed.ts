import type { Catalog, Event, RoundReferences } from "@/api/types";
import type { Draft, Fields } from "./draft";
import { sameCode, isAdditive } from "@/features/materials/catalog";

export type DailyFeed = { existing?: Event; sample?: Fields; mixed?: boolean };
export function feedReference(draft: Draft, refs?: RoundReferences, catalog?: Catalog): DailyFeed {
  const { entry, when } = draft;
  const day = when.slice(0, 10);
  if (
    entry.site !== "hualien" ||
    entry.supersedes ||
    refs?.date !== day ||
    refs.site !== entry.site
  )
    return {};
  const row = refs.rows.find(
    (r) => r.pond === entry.pond && r.cycleId === entry.cycleId && r.version === entry.version,
  );
  if (!row) return {};
  const existing = row.entries.find((e) => e.kind === "feed");
  if (existing) return { existing };
  if (row.mixedCodes) return { mixed: true };
  if (
    !row.feedCode ||
    !row.sampleAt ||
    row.sampleAt.slice(0, 7) !== day.slice(0, 7) ||
    row.sampleAt.slice(0, 10) > day ||
    !catalog
  )
    return {};
  const code = row.feedCode;
  const m = catalog.items.find(
    (r) => r.item.site === entry.site && sameCode(r.item.code, code),
  )?.item;
  if (m && (!m.active || isAdditive(m) || (m.unit !== "g" && m.unit !== "kg"))) return {};
  return {
    sample: {
      code,
      unit: "g",
      materialId: m?.id ?? "",
      materialVersion: m ? String(m.version) : "",
      sampleDay: day,
      sampleAt: row.sampleAt,
    },
  };
}

// Empty rows only. After the operator touches a quantity, retain the code and
// version they saw. Clearing a code or adding a mix is an explicit choice.
export function applyReference(d: Draft, ref: DailyFeed): Draft {
  if (!ref.sample || d.lines.length !== 1 || d.values.stopped === "true") return d;
  const row = d.lines[0];
  if (
    !row ||
    row.manual ||
    row.code ||
    row.offered ||
    row.planned ||
    row.residual ||
    row.residualSeen ||
    row.unit !== "g"
  )
    return d;
  return { ...d, lines: [{ ...row, ...ref.sample }] };
}
export function changeFeedDay(d: Draft, when: string): Fields[] {
  if (!d.lines.some((l) => l.sampleDay && l.sampleDay !== when.slice(0, 10))) return d.lines;
  return d.lines.map((l) =>
    l.sampleDay
      ? { ...l, code: "", materialId: "", materialVersion: "", sampleDay: "", sampleAt: "" }
      : l,
  );
}
