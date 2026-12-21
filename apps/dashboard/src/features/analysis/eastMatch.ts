import type { Lineage } from "@/api/types";
import { batchRows } from "./lineage";
import { batchLabel, readableBatch, lineageLabel } from "./batchLabel";

const suffix = /[(（]花蓮[)）]$/;
export function isHualienArchive(row: Lineage) {
  return !row.batchId && suffix.test(row.name.trim());
}

// Older Hualien sheets put the entire source batch (tag + date) in "mother".
// A tag alone may occur in multiple spawns. Never join on it or on the family alone.
function match(local: Lineage, east: Lineage) {
  if (local.batchId && east.batchId) return local.batchId === east.batchId ? 2 : 0;
  const family = local.family.trim();
  if (!family || family !== east.family.split(/[,，]/)[0].trim()) return 0;
  const name = local.name.trim();
  const target = isHualienArchive(east)
    ? east.name.trim().replace(suffix, "").trim()
    : east.mother.trim();
  return name === target && /^[A-Za-z]+\d+_\d{8}$/.test(name) && batchLabel(name).birth ? 1 : 0;
}

function latest(items: Lineage[]) {
  return items.reduce((day, row) => {
    const last = row.points.at(-1)?.day ?? "";
    return last > day ? last : day;
  }, "");
}

export function eastOptions(local: Lineage[], archive: Lineage[], remote: Lineage[]) {
  const groups = batchRows(local, "name");
  const roster = batchRows(
    archive.filter((r) => !isHualienArchive(r)),
    "name",
  );
  const options = [archive.filter(isHualienArchive), remote].flatMap((rows, i) =>
    batchRows(
      rows.filter((row) => row.points.length),
      "name",
    ).map(({ key, items }) => {
      const r = items[0];
      const matches = groups
        .map((group) => ({ group, strength: match(group.items[0], r) }))
        .filter((m) => m.strength > 0);
      const ambiguous =
        matches.length > 1 ||
        (matches[0]?.strength === 1 && roster.filter((g) => match(g.items[0], r)).length > 1);
      const source = ambiguous ? undefined : matches[0];
      const mother = batchLabel(r.mother);
      const label = [
        i === 0 ? "安南原表" : "花蓮場",
        mother.birth && readableBatch(r.mother),
        lineageLabel(r),
        r.family,
        !mother.birth && r.mother && "母蝦 " + r.mother,
        r.pond,
      ]
        .filter(Boolean)
        .join(" · ");
      return {
        key: i + "/" + key,
        items,
        label,
        source,
        native: i === 1,
        ambiguous,
        latest: latest(items),
      };
    }),
  );
  // At a family or mother level, select one linked batch, never pool candidates.
  options.sort(
    (a, b) =>
      (b.source?.strength ?? 0) - (a.source?.strength ?? 0) ||
      Number(b.native) - Number(a.native) ||
      b.latest.localeCompare(a.latest) ||
      a.key.localeCompare(b.key),
  );
  const best = options[0]?.source;
  const conflict = !best
    ? options.some((o) => o.ambiguous)
    : options
        .slice(1)
        .some(
          (o) =>
            o.native === options[0].native &&
            o.source?.strength === best.strength &&
            o.source.group.key === best.group.key,
        );
  return { options, automatic: best && !conflict ? options[0] : undefined, conflict };
}
