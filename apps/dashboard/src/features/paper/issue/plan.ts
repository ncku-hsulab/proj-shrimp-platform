import type { Api, Site } from "@/api/client";
import type { BroodAnimal, PaperForm, PaperIssue, Pond } from "@/api/types";
import { norm } from "@/lib/farm";
import { grid } from "../form/layout";
import type { Kind } from "../schema";

export const pageSize = grid.rowCount;
export interface Target {
  key: string;
  pond: string;
  cycleId: string;
  zone: string;
  holding: boolean;
  tag?: string;
  animalId?: string;
  sex?: BroodAnimal["sex"];
}

export interface Settings {
  site: Site;
  kind: Kind;
  date: string;
  feedCode: string;
  meal: string;
}

const eyeOrder = new Intl.Collator("zh-TW", { numeric: true });

export function targets(
  ponds: Pond[],
  animals: BroodAnimal[],
  { site, kind, date }: Settings,
): Target[] {
  const byPond = new Map<string, BroodAnimal[]>();
  if (kind === "weigh") {
    for (const animal of animals) {
      if (animal.retiredAt || animal.taggedAt.slice(0, 10) > date) continue;
      const group = byPond.get(animal.pond) ?? [];
      group.push(animal);
      byPond.set(animal.pond, group);
    }
  }

  const available: Target[] = [];
  for (const p of ponds) {
    if (
      p.site !== site ||
      !p.cycleId ||
      (p.openedAt && p.openedAt.slice(0, 10) > date) ||
      (p.status !== "active" && !(kind === "water" && p.status === "holding"))
    )
      continue;
    const row = { pond: p.code, zone: p.zone, cycleId: p.cycleId, holding: p.status === "holding" };
    if (kind !== "weigh") {
      available.push({ ...row, key: p.cycleId });
      continue;
    }
    const group = byPond.get(p.code) ?? [];
    for (const animal of group.sort((a, b) => eyeOrder.compare(a.tag, b.tag))) {
      available.push({
        ...row,
        key: p.cycleId + "/" + animal.id,
        tag: animal.tag,
        sex: animal.sex,
        animalId: animal.id,
      });
    }
  }
  return available;
}

export function matches(row: Target, site: Site, search: string) {
  return (
    !search.trim() ||
    norm(row.pond, site).includes(norm(search, site)) ||
    row.zone.includes(search.trim()) ||
    (!!row.tag && norm(row.tag).includes(norm(search)))
  );
}

export function toggleSelection(selected: Target[], rows: Target[], add: boolean) {
  if (add) {
    const existing = new Set(selected.map((row) => row.key));
    return [...selected, ...rows.filter((row) => !existing.has(row.key))];
  }
  const removed = new Set(rows.map((row) => row.key));
  return selected.filter((row) => !removed.has(row.key));
}

export function moveRow(selected: Target[], from: number, offset: -1 | 1) {
  const to = from + offset;
  if (!selected[from] || !selected[to]) return selected;
  const order = [...selected];
  [order[from], order[to]] = [order[to], order[from]];
  return order;
}

export class TargetChanged extends Error {}

export interface Plan {
  selected: Target[];
  requests: PaperIssue[];
  completed: PaperForm[];
}

export function plan(settings: Settings, selected: Target[]): Plan {
  const { site, date, kind, meal, feedCode } = settings;
  const requests: PaperIssue[] = [];
  for (let start = 0; start < selected.length; start += pageSize) {
    const rows = selected
      .slice(start, start + pageSize)
      .map(({ pond, tag }) => (tag ? { pond, tag } : { pond }));
    requests.push({
      id: crypto.randomUUID(),
      site,
      kind,
      date,
      rows,
      ...(kind === "feed" && { feedCode: feedCode.trim() }),
      ...(kind === "feed" && site === "annan" && { meal: Number(meal) }),
    });
  }
  return { selected, requests, completed: [] };
}

// Store the complete request before the first POST. If a response is lost,
// the next attempt must ask for that same sheet, not a second print identity.
export async function issuePages(
  batch: Plan,
  issue: Api["issuePaper"],
  signal: AbortSignal,
  progress: (batch: Plan) => void,
) {
  let { completed } = batch;
  for (const request of batch.requests.slice(completed.length)) {
    signal.throwIfAborted();
    const page = await issue(request);
    signal.throwIfAborted();
    const start = completed.length * pageSize;
    completed = [...completed, page];
    progress({ selected: batch.selected, requests: batch.requests, completed });
    if (
      page.id !== request.id ||
      page.site !== request.site ||
      page.kind !== request.kind ||
      page.date !== request.date ||
      page.feedCode !== request.feedCode ||
      page.meal !== request.meal ||
      !sameTargets(page, batch.selected.slice(start, start + pageSize))
    ) {
      throw new TargetChanged("開立時池期或眼標已變更，已暫停列印。請核對已開單據與現場名冊。");
    }
  }
  return completed;
}

function sameTargets(form: PaperForm, selected: Target[]) {
  const printed = form.rows;
  return (
    printed.length === selected.length &&
    printed.every(
      (row, i) =>
        row.pond === selected[i].pond &&
        row.cycleId === selected[i].cycleId &&
        row.tag === selected[i].tag &&
        row.animalId === selected[i].animalId,
    )
  );
}
