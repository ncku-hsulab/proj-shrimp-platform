export interface TrendPoint {
  date: string;
  value: number | null;
  note?: string;
}

export interface TrendSeries {
  name: string;
  color?: string;
  symbol?: number;
  style?: "scatter" | "line" | "dashed";
  points: readonly TrendPoint[];
}

export type Reading = TrendPoint & { time: number };
// Series can be sampled independently and several readings may share an instant.
export type Frame = { time: number; readings: (Reading[] | undefined)[]; timed: boolean };

const colors = [
  "var(--series-1)",
  "var(--series-2)",
  "var(--series-3)",
  "var(--series-4)",
  "var(--series-5)",
];

// Calendar days and offset-less instrument readings are Taiwan local time.
// Explicit offsets remain authoritative, regardless of the viewer's timezone.
function instant(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}(?:[T ].*)?$/.test(date)) return NaN;
  const calendar = date.slice(0, 10);
  const midnight = new Date(calendar);
  if (!Number.isFinite(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== calendar)
    return NaN;
  if (date.length === 10) return Date.parse(`${date}T00:00:00+08:00`);
  return Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(date) ? date : `${date}+08:00`);
}

export function prepare(series: readonly TrendSeries[]) {
  const frames = new Map<number, Frame>();
  let min = Infinity,
    max = -Infinity;
  const lines = series.map(({ name, color, points, symbol, style }, index) => {
    const readings: Reading[] = [];
    for (const point of points) {
      const time = instant(point.date);
      if (!Number.isFinite(time)) continue;
      const value = Number.isFinite(point.value) ? point.value : null;
      if (value !== null) {
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
      const reading = { ...point, time, value };
      readings.push(reading);
      const frame: Frame = frames.get(time) ?? { time, readings: [], timed: false };
      frame.timed ||= point.date.length > 10;
      (frame.readings[index] ??= []).push(reading);
      frames.set(time, frame);
    }
    return {
      name,
      symbol: symbol ?? index,
      style,
      color: color ?? colors[index % colors.length],
      readings: readings.sort((a, b) => a.time - b.time),
    };
  });
  return { lines, min, max, frames: Array.from(frames.values()).sort((a, b) => a.time - b.time) };
}

export type TrendData = ReturnType<typeof prepare>;

// Frames are sorted and nonempty for a rendered plot. Ties favour the earlier observation.
export function nearest(frames: readonly Frame[], time: number) {
  let lo = 0,
    hi = frames.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (frames[mid].time < time) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && time - frames[lo - 1].time <= frames[lo].time - time ? lo - 1 : lo;
}
