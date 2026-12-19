import type { Api, EventFilter } from "./client";
import type { Event } from "./types";

// A report must finish on the same login that requested its first page.
// Callers may additionally cancel the operation when they leave the page.
export async function collectEvents(
  api: Api,
  filter: EventFilter,
  cancel?: AbortSignal,
): Promise<Event[]> {
  const session = api.signal();
  const signal = cancel ? AbortSignal.any([session, cancel]) : session;
  const events: Event[] = [];
  let before: string | undefined;
  do {
    signal.throwIfAborted();
    const page = await api.events({ ...filter, before, limit: 300 }, signal);
    signal.throwIfAborted();
    events.push(...page.items);
    before = page.next;
  } while (before);
  return events;
}
