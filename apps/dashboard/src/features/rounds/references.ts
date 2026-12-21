import type { Board, Event, Pond, RoundReferences, Water } from "@/api/types";
import { editCell, eligible, lockedReason, reviewRound, type Draft, type Mode } from "./draft";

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

// Capture the exact rows shown at review, including any same-day records.
// A pending submission must not be reinterpreted against a refreshed board.
export function reviewForDay({
  board,
  site,
  mode,
  draft,
  references,
  confirmed,
  now,
}: {
  board: Board;
  site: Pond["site"];
  mode: Mode;
  draft: Draft;
  references: Pick<ReturnType<typeof matchReferences>, "byPond" | "dailyEntries">;
  confirmed: Readonly<Record<string, boolean>>;
  now?: string;
}) {
  const review = reviewRound(board, site, mode, draft, now, references.dailyEntries);
  const rows = review.rows.map((row) => {
    const existing = references.byPond.get(row.code);
    const repeat = mode === "water" && !row.problem && !!existing?.count;
    return { ...row, existing, repeatConfirmed: repeat ? !!confirmed[row.code] : undefined };
  });
  return {
    draft,
    mode,
    rows,
    error: review.error,
    items: review.items,
    unconfirmed: rows.some((row) => row.repeatConfirmed === false),
  };
}

export type DayReview = ReturnType<typeof reviewForDay>;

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

// Fill only untouched ponds from the previous day's single-feed total. The rows
// stay an editable draft and pass the usual review before anything is saved.
export function carryPreviousDay(
  draft: Draft,
  ponds: Pond[],
  previous: RoundReferences | undefined,
  taken: ReadonlySet<string>,
  usable: (code: string) => boolean,
) {
  let next = draft;
  let filled = 0;
  for (const pond of ponds) {
    if (!eligible(pond, "feed") || draft.rows[pond.code] || taken.has(pond.code)) continue;
    const row = previous?.rows.find((r) => r.pond === pond.code);
    if (!row || row.cycleId !== pond.cycleId) continue;
    const feed = row.entries.find((e) => e.kind === "feed")?.data.observation?.feed;
    const line = feed?.lines?.[0];
    if (feed?.stopped || feed?.lines?.length !== 1 || line?.offered === undefined) continue;
    if ((line.unit !== "g" && line.unit !== "kg") || !usable(line.code)) continue;
    const grams = line.unit === "kg" ? Number((line.offered * 1000).toFixed(3)) : line.offered;
    next = editCell(editCell(next, pond, "code", line.code), pond, "offered", String(grams));
    filled++;
  }
  return { draft: next, filled };
}
