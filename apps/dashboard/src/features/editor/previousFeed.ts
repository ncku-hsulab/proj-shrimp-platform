import type { Event } from "@/api/types";
import { sameCode } from "../materials/catalog";
import { emptyFeed, type Fields } from "./draft";
import { portionPatch, type FeedOption } from "./feedOptions";

export type PreviousFeed = {
  id: string;
  day: string;
  meal?: number;
  lines: Fields[];
  // Items that can no longer be entered as recorded, e.g. a retired product.
  skipped: string[];
};

export const feedDay = (e: Event) => e.data.observation?.feed?.day ?? e.at.slice(0, 10);

// The most recent earlier work day in the same pond cycle. Meals are matched by
// number and fall back to that day's last one. Leftovers belong to the old meal.
export function previousFeed(
  events: Event[],
  options: FeedOption[],
  { cycleId, day, meal }: { cycleId?: string; day: string; meal?: number },
): PreviousFeed | undefined {
  if (!cycleId || !day) return;
  const earlier = events.filter(
    (e) =>
      e.kind === "feed" &&
      e.cycleId === cycleId &&
      !e.replacedBy &&
      feedDay(e) < day &&
      !!e.data.observation?.feed?.lines?.some((l) => l.offered !== undefined),
  );
  const last = earlier.reduce((latest, e) => (feedDay(e) > latest ? feedDay(e) : latest), "");
  const meals = earlier
    .filter((e) => feedDay(e) === last)
    .toSorted((a, b) => b.at.localeCompare(a.at));
  const source = meals.find((e) => e.data.observation?.feed?.meal === meal) ?? meals[0];
  if (!source) return;
  const feed = source.data.observation?.feed;
  if (feed?.stopped) return;
  const skipped: string[] = [];
  const lines: Fields[] = [];
  for (const line of feed?.lines ?? []) {
    if (line.offered === undefined) continue;
    const item = options.find((o) => sameCode(o.code, line.code));
    if (!item || (item.material && item.material.unit !== line.unit)) {
      skipped.push(line.code);
      continue;
    }
    lines.push({
      ...emptyFeed(),
      ...portionPatch(item),
      unit: line.unit,
      offered: String(line.offered),
    });
  }
  return lines.length
    ? { id: source.id, day: last, meal: feed?.meal, lines, skipped }
    : undefined;
}
