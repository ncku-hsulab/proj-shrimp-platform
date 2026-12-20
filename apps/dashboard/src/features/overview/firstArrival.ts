import type { Trace } from "@/api/types";
import { localInput } from "@/lib/time";

// A move can have several positive legs for one batch in a single event.
// Count only that first receipt, never additions from later events.
export function firstArrival(trace?: Trace, cycle?: string) {
  if (!cycle || !trace) return;
  const legs = trace.legs.filter((l) => l.cycleId === cycle && l.delta > 0);
  const first = legs[0];
  if (!first) return;
  return {
    at: first.at,
    day: localInput(new Date(first.at)).slice(0, 10),
    count: legs.reduce((sum, l) => sum + (first.eventId === l.eventId ? l.delta : 0), 0),
  };
}
