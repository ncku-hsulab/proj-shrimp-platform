import type { Material, PondAnalysis, Usage } from "@/api/types";
import { dayCount } from "@/lib/time";

export type Demand = {
  code: string;
  first: number;
  second: number;
  packKg?: number;
  ponds: number;
};
export type Change = { day: number; code: string };
export function consumption(pond: PondAnalysis, date: string) {
  for (const span of [10, 20, 30]) {
    const rows = pond.feeding.filter(
      (f) => dayCount(f.date, date) >= 0 && dayCount(f.date, date) < span,
    );
    const complete = rows.filter(
      (f) => f.offeredG !== undefined && !f.missingOffers && (!f.otherUnits || f.stopped),
    );
    if (complete.length) {
      const total = complete.reduce((sum, row) => sum + row.offeredG!, 0);
      return {
        span,
        days: complete.length,
        dailyKg: total / complete.length / 1000,
        omitted: rows.length - complete.length,
      };
    }
  }
  return { span: 30, days: 0, dailyKg: undefined, omitted: pond.feeding.length };
}
function projection(pond: PondAnalysis, date: string) {
  // A day contributes at most one observation. The API already isolates
  // complete-pond samples since the last stock movement.
  const weights = new Map<string, number>();
  for (const item of pond.weights) {
    if (
      item.weightG !== undefined &&
      item.weightG > 0 &&
      dayCount(item.date, date) >= 0 &&
      dayCount(item.date, date) < 60
    )
      weights.set(item.date, item.weightG);
  }
  const series = Array.from(weights)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-4);
  const latest = series.at(-1);
  if (!latest) return {};
  const slopes = series
    .slice(1)
    .map(([day, weight], i) => (weight - series[i][1]) / dayCount(series[i][0], day))
    .sort((a, b) => a - b);
  const mid = slopes.length >> 1;
  const median = slopes.length
    ? slopes.length % 2
      ? slopes[mid]
      : (slopes[mid - 1] + slopes[mid]) / 2
    : undefined;
  const growth = median === undefined ? undefined : Math.max(0, median);
  const [sampleDate, measured] = latest;
  return {
    sampleDate,
    measured,
    growth,
    current: measured + (growth ?? 0) * dayCount(sampleDate, date),
  };
}
export function forecast(ponds: PondAnalysis[], materials: Material[], date: string) {
  const stages = materials
    .filter((m) => m.active && m.category === "feed" && m.fromWeightG !== undefined)
    .sort((a, b) => b.fromWeightG! - a.fromWeightG!);
  const byCode = new Map<string, Demand>();
  const rows = ponds.map((p) => {
    const base = consumption(p, date);
    const projected = projection(p, date);
    const stageAt = (d: number) =>
      projected.current === undefined
        ? undefined
        : stages.find((m) => m.fromWeightG! <= projected.current! + d * (projected.growth ?? 0));
    const changes: Change[] = [];
    const seen = new Set<string>();
    const code = stageAt(0)?.code ?? "";
    let prior = code;
    if (base.dailyKg !== undefined) {
      for (let day = 1; day <= 60; day++) {
        const grade = stageAt(day);
        const next = grade?.code ?? "";
        if (next !== prior) changes.push({ day, code: next });
        prior = next;
        const output = byCode.get(next) ?? {
          code: next,
          first: 0,
          second: 0,
          packKg: grade?.packKg,
          ponds: 0,
        };
        if (!seen.has(next)) {
          seen.add(next);
          output.ponds++;
        }
        if (day <= 30) output.first += base.dailyKg;
        else output.second += base.dailyKg;
        byCode.set(next, output);
      }
    }
    return { pond: p.pond, ...base, ...projected, code, changes };
  });
  return {
    rows,
    demand: Array.from(byCode.values()).sort(
      (a, b) =>
        Number(!a.code) - Number(!b.code) ||
        a.code.localeCompare(b.code, "zh-TW", { numeric: true }),
    ),
  };
}

export function usageByItem(entries: Usage[]) {
  const totals = new Map<
    string,
    { code: string; unit: string; amount: number; additive: boolean; days: Set<string> }
  >();
  for (const u of entries) {
    const unit = u.unit === "kg" ? "g" : u.unit === "L" ? "mL" : u.unit;
    const key = JSON.stringify([u.code, unit, u.additive]);
    const group = totals.get(key) ?? {
      code: u.code,
      unit,
      amount: 0,
      additive: u.additive,
      days: new Set<string>(),
    };
    group.amount += u.amount * (unit === u.unit ? 1 : 1000);
    group.days.add(u.date);
    totals.set(key, group);
  }
  return [...totals.values()];
}
