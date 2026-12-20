import type { TrendSeries } from "@ui";

export type WindowDays = { start: string; end: string };
export function localDay(date: string) {
  if (date.length <= 10 || !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(date)) return date.slice(0, 10);
  const time = Date.parse(date);
  return Number.isFinite(time) ? new Date(time + 28800000).toISOString().slice(0, 10) : "";
}
export function extent(dates: Iterable<string>) {
  let start = "",
    end = "";
  for (const date of dates) {
    const day = localDay(date);
    if (!day) continue;
    if (!start || day < start) start = day;
    if (day > end) end = day;
  }
  return { start, end };
}
export function recent({ start, end }: WindowDays, days: number) {
  const first = new Date(Date.parse(end) - (days - 1) * 86400000).toISOString().slice(0, 10);
  return { start: first < start ? start : first, end };
}
export function within(series: readonly TrendSeries[], { start, end }: WindowDays) {
  return series.map((line) => ({
    ...line,
    points: line.points.filter((point) => {
      const day = localDay(point.date);
      return day >= start && day <= end;
    }),
  }));
}
