import { WeightReadings, readingDescription } from "./WeightReadings";
import { batchLabel, batchIdentity } from "./batchLabel";
import { useId, useMemo, type ReactNode } from "react";
import { ChevronDown, Dna, Venus, Layers } from "lucide-react";
import { Reveal } from "@ui";
import { weightSeries } from "./familyWeights";
import type { GrowthGroup } from "./lineage";

type Props = {
  group: GrowthGroup;
  open: boolean;
  active: boolean;
  containsSelection: boolean;
  toggle: () => void;
  select: () => void;
  children: ReactNode;
};

function describe({ kind, items }: GrowthGroup) {
  const series = weightSeries(items);
  const related = [
    ...new Set(items.map((row) => (kind === "家系" ? row.mother : row.family)).filter(Boolean)),
  ];
  return { series, origin: related.length === 1 ? related[0] : null };
}
export function GrowthBranch({
  group,
  open,
  active,
  containsSelection,
  toggle,
  select,
  children,
}: Props) {
  const id = useId();
  const { kind, title, batches } = group;
  const { code, birth } = kind === "批次" ? batchIdentity(group.items[0]) : batchLabel(title);
  const Icon = kind === "家系" ? Dna : kind === "母蝦" ? Venus : Layers;
  const { origin, series } = useMemo(() => describe(group), [group]);
  return (
    <div className="batch-stays" data-contains-selection={containsSelection || undefined}>
      <div className="lineage-row" data-active={active || undefined}>
        <button
          aria-pressed={active}
          aria-describedby={id + "-weights"}
          aria-label={kind + " " + title + " 整體均重"}
          onClick={select}
        >
          <b>
            <Icon size={15} aria-hidden />
            {kind === "家系" ? title : code}
            {birth && kind !== "家系" ? (
              <time className="birth" dateTime={birth}>
                出生 {birth.replaceAll("-", "/")}
              </time>
            ) : batches ? (
              <em>{batches.length} 批</em>
            ) : (
              origin && <em>{origin}</em>
            )}
          </b>
          <span hidden id={id + "-weights"}>
            {readingDescription(series)}
          </span>
          {series.length ? <WeightReadings series={series} /> : <small>尚無秤重</small>}
        </button>
        {batches && (
          <button
            aria-label={title + " 的批次"}
            aria-expanded={open}
            aria-controls={open ? id : undefined}
            onClick={toggle}
          >
            <ChevronDown size={16} aria-hidden />
          </button>
        )}
      </div>
      <Reveal open={open} id={id}>
        <div className="disclosure-inner">{children}</div>
      </Reveal>
    </div>
  );
}
