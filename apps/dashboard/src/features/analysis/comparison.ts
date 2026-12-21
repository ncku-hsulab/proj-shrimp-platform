import { batchIdentity } from "./batchLabel";
import { weightSeries } from "./familyWeights";
import type { GrowthGroup } from "./lineage";

export function compareBatches(groups: GrowthGroup[]) {
  const rows = groups
    .map((group) => {
      const lines = weightSeries(group.items);
      const points = lines.flatMap((line) => line.points);
      const days = points.map((p) => p.date).sort();
      const { code, birth } = batchIdentity(group.items[0]);
      const ageStart = birth && days.length && days[0] >= birth ? birth : undefined;
      return {
        ageStart,
        group,
        code,
        birth,
        lines,
        first: days.at(0),
        last: days.at(-1),
        peak: Math.max(0, ...points.map((p) => p.value)),
      };
    })
    .sort((a, b) => (b.first ?? "").localeCompare(a.first ?? "") || a.code.localeCompare(b.code));
  const first = rows.findLast((row) => row.first)?.first;
  const last = rows
    .map((row) => row.last ?? "")
    .sort()
    .at(-1);
  const duration = Math.max(
    0,
    ...rows.map((r) => (r.first && r.last ? Date.parse(r.last) - Date.parse(r.first) : 0)),
  );
  const maxAge = Math.max(
    0,
    ...rows.map((r) => (r.ageStart && r.last ? Date.parse(r.last) - Date.parse(r.ageStart) : 0)),
  );
  const ageCount = rows.filter((r) => r.ageStart).length;
  return {
    rows,
    first,
    last,
    duration,
    maxAge,
    ageCount,
    peak: Math.max(1, ...rows.map((r) => Math.ceil(r.peak))),
  };
}
export type Comparison = ReturnType<typeof compareBatches>;
export type ComparedBatch = Comparison["rows"][number];
