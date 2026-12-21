import type { Lineage } from "@/api/types";
import { dayCount } from "@/lib/time";
import { batchIdentity } from "./batchLabel";
import { weightSeries } from "./familyWeights";
import { batchRows } from "./lineage";

export type SampleSex = ReturnType<typeof weightSeries>[number]["sex"];
type Sample = {
  code: string;
  birth: string;
  source: string;
  date: string;
  value: number;
  coverage: string;
  method: string;
};
type Measurements = Map<number, Map<string, Sample[]>>;

export function ageIndex(rows: Lineage[]) {
  const bySex: Record<SampleSex, Measurements> = {
    mixed: new Map(),
    male: new Map(),
    female: new Map(),
  };
  let missingBirth = 0,
    missingFamily = 0,
    invalid = 0;
  for (const { items } of batchRows(rows, "name")) {
    const family = items[0].family.trim();
    const { code, birth, source } = batchIdentity(items[0]);
    if (!family || family === "未登記") {
      missingFamily++;
      continue;
    }
    if (!birth) {
      missingBirth++;
      continue;
    }
    // Combine pond stays first. One batch contributes at most one mean per
    // age and sex, regardless of its number of ponds or its inventory.
    for (const line of weightSeries(items)) {
      const days = bySex[line.sex];
      for (const point of line.points) {
        const age = dayCount(birth, point.date);
        if (!Number.isFinite(age) || age < 0) {
          invalid++;
          continue;
        }
        const families = days.get(age) ?? new Map<string, Sample[]>();
        const samples = families.get(family) ?? [];
        samples.push({ ...point, code, birth, source });
        families.set(family, samples);
        days.set(age, families);
      }
    }
  }
  return { bySex, missingBirth, missingFamily, invalid };
}

export function rankedFamilies(families: Map<string, Sample[]>) {
  return Array.from(families, ([name, samples]) => ({
    name,
    samples,
    mean: samples.reduce((sum, p) => sum + p.value, 0) / samples.length,
  })).sort((a, b) => b.mean - a.mean || a.name.localeCompare(b.name));
}

export function preferredAge(days: Measurements, family: string) {
  // Prefer direct comparisons including the selected family, with the
  // greatest coverage. For a tie, show the older age.
  return [...days].sort(
    ([a, x], [b, y]) => Number(y.has(family)) - Number(x.has(family)) || y.size - x.size || b - a,
  )[0]?.[0];
}
