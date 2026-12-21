import { PondCode } from "@/components/PondCode";
import { Check, MapPin, Plus, ChevronDown, Layers, Dna, Venus } from "lucide-react";
import { Reveal } from "@ui";
import { useState, useId, useMemo } from "react";
import type { Lineage } from "@/api/types";
import { batchRows, type GrowthGroup } from "./lineage";
import { groupWeights } from "./familyWeights";
import { GrowthWindow } from "./GrowthWindow";
import "./batch-list.css";

type Props = {
  entries: GrowthGroup[];
  label: string;
  chosen: Lineage[];
  active?: string;
  select: (ids: string[], key?: string) => void;
};

export function BatchList({ entries, label, chosen, active, select }: Props) {
  const [expanded, setExpanded] = useState<string>();
  const id = useId();
  const summaries = useMemo(
    () =>
      new Map(
        entries.map(({ key, items, kind }) => {
          const ponds = new Set(items.map((r) => r.pond).filter(Boolean));

          const related = [
            ...new Set(items.map((r) => (kind === "家系" ? r.mother : r.family)).filter(Boolean)),
          ];
          const last = groupWeights(items).at(-1);
          const source = kind === "家系" ? "母蝦" : "家系";
          const origin =
            related.length === 1
              ? source + " " + related[0]
              : related.length > 1
                ? related.length + " " + source
                : null;

          return [key, { ponds, origin, last, count: batchRows(items, "name").length }] as const;
        }),
      ),
    [entries],
  );
  const ids = chosen.map((r) => r.id);
  function stay(row: Lineage, group: GrowthGroup) {
    const pressed = ids.includes(row.id);
    const repeat = group.items.some((r) => r !== row && r.pond === row.pond && r.name === row.name);
    const last = row.points.at(-1);
    const date = repeat && row.points[0]?.day;
    const name = [row.name, row.pond, date].filter(Boolean).join(" ");
    return (
      <div key={row.id} className="lineage-row" data-active={pressed || undefined}>
        <button
          aria-pressed={pressed}
          aria-label={name}
          onClick={() => select([row.id], group.key)}
        >
          <b>
            {row.name || "未登記批次"}
            {last && <time title={last.day + " 均重"}>{last.grams.toFixed(2)} g</time>}
          </b>
          {group.kind !== "家系" && (
            <small>
              <Dna size={13} aria-hidden />
              家系 {row.family || "未登記"}
            </small>
          )}
          <small>
            <MapPin size={13} aria-hidden />
            {row.pond ? <PondCode code={row.pond} /> : "池位未登記"}
            {date && <time>{date}</time>}
            <span>{row.points.length ? row.points.length + " 次秤重" : "尚無秤重"}</span>
          </small>
        </button>
        {chosen.length > 0 && (entries.length > 1 || group.items.length > 1) && (
          <button
            aria-label={(pressed ? "取消比較 " : "加入比較 ") + name}
            disabled={
              pressed
                ? chosen.length === 1
                : chosen.length >= 3 || !row.points.length || !chosen[0].points.length
            }
            onClick={() => select(pressed ? ids.filter((x) => x !== row.id) : [...ids, row.id])}
          >
            {pressed ? <Check size={17} /> : <Plus size={17} />}
          </button>
        )}
      </div>
    );
  }
  return (
    <section className="lineage-list">
      <h2>
        {label} <small>{entries.length}</small>
        <small className="weight-heading">最近均重</small>
      </h2>
      <GrowthWindow entries={entries}>
        {(group) => {
          if (!group.aggregate) return stay(group.items[0], group);
          const { key, items, title, kind } = group;
          const open = expanded === key;
          const Icon = kind === "家系" ? Dna : kind === "母蝦" ? Venus : Layers;
          const { ponds, origin, last, count } = summaries.get(key)!;
          return (
            <div
              className="batch-stays"
              data-contains-selection={items.some((r) => ids.includes(r.id)) || undefined}
            >
              <div className="lineage-row" data-active={active === key || undefined}>
                <button
                  aria-pressed={active === key}
                  aria-label={kind + " " + title + " 整體均重"}
                  onClick={() => select([], key)}
                >
                  <b>
                    <Icon size={15} aria-hidden />
                    {title}
                    {last && <time title={last.date + " 均重"}>{last.value.toFixed(2)} g</time>}
                  </b>
                  <small>
                    {origin && <em>{origin}</em>}
                    {kind !== "批次" && count + " 批"}{" "}
                    <span>{ponds.size ? ponds.size + " 池" : "池位未登記"}</span>
                  </small>
                </button>
                <button
                  aria-label={title + " 的池位"}
                  aria-expanded={open}
                  aria-controls={open ? id : undefined}
                  onClick={() => setExpanded(open ? undefined : key)}
                >
                  <ChevronDown size={16} aria-hidden />
                </button>
              </div>
              <Reveal open={open} id={open ? id : undefined}>
                <div className="disclosure-inner">{items.map((row) => stay(row, group))}</div>
              </Reveal>
            </div>
          );
        }}
      </GrowthWindow>
    </section>
  );
}
