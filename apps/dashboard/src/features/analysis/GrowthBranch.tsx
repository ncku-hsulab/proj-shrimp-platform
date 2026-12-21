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
  const source = kind === "家系" ? "母蝦" : "家系";
  const origin =
    related.length === 1
      ? source + " " + related[0]
      : related.length > 1
        ? related.length + " " + source
        : null;
  return {
    origin,
    scopes: series.map((s) => s.name).join(" · "),
    last: series.length === 1 ? series[0].points.at(-1) : undefined,
  };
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
  const Icon = kind === "家系" ? Dna : kind === "母蝦" ? Venus : Layers;
  const { origin, scopes, last } = useMemo(() => describe(group), [group]);
  return (
    <div className="batch-stays" data-contains-selection={containsSelection || undefined}>
      <div className="lineage-row" data-active={active || undefined}>
        <button
          aria-pressed={active}
          aria-label={kind + " " + title + " 整體均重"}
          onClick={select}
        >
          <b>
            <Icon size={15} aria-hidden />
            {title}
            {last && <time title={last.date + " 均重"}>{last.value.toFixed(2)} g</time>}
          </b>
          <small>
            {origin && <em>{origin}</em>}
            {batches && batches.length + " 批"}
            <span>{scopes || "尚無秤重"}</span>
          </small>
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
