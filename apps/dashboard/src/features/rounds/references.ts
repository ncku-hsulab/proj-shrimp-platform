import type { Board, Event, Pond, RoundReferences, Water } from "@/api/types";
import { editCell, eligible, lockedReason, type Draft, type Mode } from "./draft";

export type DayReference = {
  entries: Event[];
  olderSensors: number;
  count: number;
  sample?: { code: string; at: string };
  mixedCodes: boolean;
};

// A version change in this site invalidates the cached shift, even if it
// came from another operator. Changing category or time of day does not.
export function siteVersions(board: Board, site: Pond["site"]) {
  return board.ponds
    .filter((p) => p.site === site)
    .map((p) => p.version)
    .join(",");
}

export function matchReferences(
  board: Board,
  site: Pond["site"],
  date: string,
  mode: Mode,
  kind: Water["kind"],
  data?: RoundReferences,
) {
  const byPond = new Map<string, DayReference>();
  const dailyEntries = new Set<string>();
  if (!data || data.site !== site || data.date !== date)
    return { byPond, dailyEntries, stale: Boolean(data) };
  const rows = new Map(data.rows.map((r) => [r.pond, r]));
  let stale = false;
  for (const pond of board.ponds) {
    if (pond.site !== site || !eligible(pond, mode)) continue;
    const row = rows.get(pond.code);
    if (!row || row.cycleId !== pond.cycleId || row.version !== pond.version) {
      stale = true;
      continue;
    }
    const entries = row.entries.filter((e) =>
      mode === "water" ? e.data.observation?.water?.kind === kind : e.kind === "feed",
    );
    const olderSensors = mode === "water" ? (row.olderSensors?.[kind] ?? 0) : 0;
    if (mode === "feed" && entries.length) dailyEntries.add(pond.code);
    const sample =
      mode === "feed" && !row.mixedCodes && row.feedCode && row.sampleAt && !entries.length
        ? { code: row.feedCode, at: row.sampleAt }
        : undefined;
    byPond.set(pond.code, {
      entries,
      olderSensors,
      count: entries.length + olderSensors,
      sample,
      mixedCodes: row.mixedCodes,
    });
  }
  return { byPond, dailyEntries, stale };
}

export function applySampleCode(
  draft: Draft,
  pond: Pond,
  sample: NonNullable<DayReference["sample"]>,
): Draft {
  const row = draft.rows[pond.code];
  if (
    !eligible(pond, "feed") ||
    !sample.code.trim() ||
    (row && lockedReason(row, pond, "feed")) ||
    row?.values.code ||
    row?.values.stopped ||
    sample.at.slice(0, 7) !== draft.when.slice(0, 7) ||
    sample.at.slice(0, 10) > draft.when.slice(0, 10)
  )
    return draft;
  const next = editCell(draft, pond, "code", sample.code);
  next.rows[pond.code].sampleAt = sample.at;
  return next;
}

// Only an explicitly adopted hint expires when switching to a different day.
// Never erase hand-entered codes, quantities or other ponds' measurements.
export function changeDate(draft: Draft, when: string): Draft {
  if (draft.when.slice(0, 10) === when.slice(0, 10)) return { ...draft, when };
  const rows = { ...draft.rows };
  for (const [key, row] of Object.entries(draft.rows)) {
    if (!row.sampleAt) continue;
    const values = { ...row.values };
    delete values.code;
    if (Object.keys(values).length) rows[key] = { entry: row.entry, values };
    else delete rows[key];
  }
  return { ...draft, when, rows };
}
