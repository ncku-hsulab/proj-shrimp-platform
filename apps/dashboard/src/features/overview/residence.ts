import type { Leg } from "@/api/types";
import { dayCount, localInput } from "@/lib/time";

// Legs arrive in ledger order. Sex reclassification can debit and credit
// the same pond in one event and must not reset a batch's arrival date.
export function currentStay(legs: Leg[], cycle?: string) {
  if (!cycle) return;
  const events = new Map<string, { at: string; delta: number }>();
  for (const leg of legs) {
    if (leg.cycleId !== cycle) continue;
    const event = events.get(leg.eventId) ?? { at: leg.at, delta: 0 };
    event.delta += leg.delta;
    events.set(leg.eventId, event);
  }
  let count = 0;
  let entered: string | undefined;
  let latest: string | undefined;
  for (const { delta, at } of events.values()) {
    if (!count && delta > 0) entered = at;
    if (delta > 0) latest = at;
    count += delta;
    if (count < 0) return;
  }
  if (count && entered && latest) return { count, entered, latest };
}

export function elapsedDays(from: string | undefined, now: string) {
  if (!from || !(Date.parse(from) <= Date.parse(now))) return;
  return dayCount(localInput(new Date(from)), localInput(new Date(now)));
}

// Spawn date and stocking date do not establish a hatch date.
export function hatchAge(hatched: string | undefined, now: string, entered?: string) {
  if (entered && hatched && Date.parse(hatched) > Date.parse(entered)) return;
  return elapsedDays(hatched, now);
}
