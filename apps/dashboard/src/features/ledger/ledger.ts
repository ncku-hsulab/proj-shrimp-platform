import type { Batch, Event } from "@/api/types";
import { kinds, sites } from "@/lib/farm";
import { details } from "./details";

// SQLite's built-in lower() folds ASCII. Preserve the original offsets and
// punctuation so the highlighted literal matches the server's instr() search.
const fold = (text: string) => text.replace(/[A-Z]/g, (c) => c.toLowerCase());

export function literalMatches(text: string, search: string) {
  const term = fold(search.trim());
  if (!term) return [];
  const value = fold(text);
  const matches: number[] = [];
  for (
    let start = value.indexOf(term);
    start !== -1;
    start = value.indexOf(term, start + term.length)
  ) {
    matches.push(start);
  }
  return matches;
}

// A match can be in a note or in the batch metadata instead of the summary.
// Show the relevant fragment even if the note is wider than the visible row.
export function matchContext(event: Event, batch: Batch | undefined, search: string) {
  const fields = [
    event.note,
    batch?.name,
    batch?.family,
    event.actor,
    event.summary,
    event.paperId,
  ];
  if (search.trim()) {
    for (const value of fields) {
      if (!value) continue;
      const start = literalMatches(value, search)[0];
      if (start === undefined) continue;
      if (value === event.summary && start < 9) break;
      if (start > 9)
        return "…" + Array.from(value.slice(0, start)).slice(-5).join("") + value.slice(start);
      return value;
    }
  }
  return event.note || batch?.name;
}

export function changeSelection(current: ReadonlySet<string>, id: string, checked: boolean) {
  const next = new Set(current);
  if (checked) next.add(id);
  else next.delete(id);
  return next;
}

// Resolve by identity against the current result set, never virtual row
// indexes. A refetch may reorder, correct or remove an earlier operation.
export function selectedEvents(events: readonly Event[], ids: ReadonlySet<string>) {
  if (!ids.size) return [];
  const remaining = new Set(ids);
  return events.filter((event) => remaining.delete(event.id));
}

export function origin(e: Event) {
  if (e.paperId) return "紙單回填";
  return e.source === "sensor" ? "感測器" : "人工登記";
}

export function eventCsvRows(events: readonly Event[], batches: ReadonlyMap<string, Batch>) {
  return [
    [
      "發生時間",
      "場別",
      "池號",
      "類別",
      "批次",
      "內容",
      "來源",
      "操作人",
      "登記時間",
      "作業ID",
      "池期ID",
      "原筆",
      "取代者",
      "紙單ID",
      "紙單列次",
    ],
    ...events.map((e) => [
      e.at,
      sites[e.site],
      e.pond,
      kinds[e.kind],
      e.batchId ? batches.get(e.batchId)?.name : undefined,
      details(e)
        .map((x) => x.join(" "))
        .join("、"),
      e.source,
      e.actor,
      e.recorded,
      e.id,
      e.cycleId,
      e.supersedes,
      e.replacedBy,
      e.paperId,
      e.paperIndex === undefined ? undefined : e.paperIndex + 1,
    ]),
  ];
}
