import type { Fields } from "./draft";

const read = (raw?: string) => (raw?.trim() ? Number(raw) : undefined);

// Compares only what was counted. A partial sex count is a normal state.
export function sexBalance(fields: Fields) {
  const count = read(fields.count);
  const female = read(fields.femaleCount);
  const male = read(fields.maleCount);
  if (female === undefined && male === undefined) return;
  const sexed = (female ?? 0) + (male ?? 0);
  if (count === undefined)
    return female !== undefined && male !== undefined
      ? ({ state: "suggest", sexed } as const)
      : undefined;
  if (sexed > count || (female !== undefined && male !== undefined && sexed !== count))
    return { state: "differs", sexed, difference: Math.abs(sexed - count) } as const;
  return sexed === count ? ({ state: "match", sexed } as const) : undefined;
}

export type LastSample = { at: string; mean: number };
const day = 86_400_000;

// Growth is descriptive. A lighter or doubled mean usually means the tray
// weight or the head count was mistyped, so it asks rather than blocks.
export function compareSample(mean: number | undefined, last: LastSample | undefined, at: string) {
  if (mean === undefined || !Number.isFinite(mean) || !last || last.mean <= 0) return;
  const days = (Date.parse(at) - Date.parse(last.at)) / day;
  if (!(days > 0)) return;
  const change = mean - last.mean;
  return {
    change,
    perDay: days >= 1 ? change / days : undefined,
    check: mean < last.mean ? "lighter" : mean > last.mean * 2 ? "doubled" : undefined,
  } as const;
}
