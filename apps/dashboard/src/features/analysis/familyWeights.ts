import type { Lineage, LineagePoint } from "@/api/types";

type Reading = LineagePoint & { pond: string; batch: string };

function dailyWeight(date: string, readings: Reading[]) {
  const ponds = new Map<string, number[]>();
  let grams = 0;
  let count = 0;
  let complete = true;
  for (const r of readings) {
    const group = ponds.get(r.pond) ?? [];
    group.push(r.grams);
    ponds.set(r.pond, group);
    if (r.sampleCount && r.sampleCount > 0 && r.totalWeightG != null) {
      count += r.sampleCount;
      grams += r.totalWeightG;
    } else complete = false;
  }
  const known = [...ponds.keys()].filter(Boolean);
  const missing = known.length !== ponds.size;
  const coverage = missing
    ? [known.length ? known.length + " 池" : "", "池位未全"].filter(Boolean).join(" · ")
    : known.length + " 池";
  // Never treat an unknown pond as a single shared physical location.
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  const value = complete
    ? grams / count
    : missing
      ? mean(readings.map((r) => r.grams))
      : mean([...ponds.values()].map(mean));
  const method = complete ? "抽樣 " + count + " 尾" : missing ? "紀錄等權" : "各池等權";
  const batches = [...new Set(readings.map((r) => r.batch).filter(Boolean))];
  const origin = batches.length > 2 ? batches.length + " 批" : batches.join("、");
  return {
    date,
    value,
    coverage,
    method,
    note: [origin, coverage, method].filter(Boolean).join(" · "),
    ponds: known,
  };
}

// The caller supplies the current site's filtered rows. Never carry a pond's
// last measurement forward to a day on which it was not sampled.
export function groupWeights(rows: Lineage[], sex: NonNullable<LineagePoint["sex"]> = "mixed") {
  const days = new Map<string, Reading[]>();
  for (const row of rows) {
    for (const point of row.points) {
      if ((point.sex ?? "mixed") !== sex) continue;
      const group = days.get(point.day) ?? [];
      group.push({ ...point, pond: row.pond.trim(), batch: row.name });
      days.set(point.day, group);
    }
  }
  return [...days]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, group]) => dailyWeight(day, group));
}

// A sex-specific subsample can also be part of the overall sample.
// Never pool these series, even when they share a measurement date.
export function weightSeries(rows: Lineage[]) {
  const names = { mixed: "未分性別", female: "母蝦", male: "公蝦" };
  const palette = { mixed: "var(--muted)", female: "var(--series-5)", male: "var(--series-4)" };
  const symbols = { mixed: 0, female: 1, male: 2 };
  return (["mixed", "female", "male"] as const)
    .map((sex) => ({
      sex,
      name: names[sex],
      color: palette[sex],
      symbol: symbols[sex],
      points: groupWeights(rows, sex),
    }))
    .filter((s) => s.points.length);
}
