import { PondCode } from "@/components/PondCode";
import { Check, MapPin, Plus, Dna } from "lucide-react";
import { GrowthBranch } from "./GrowthBranch";
import { useState } from "react";
import type { Lineage } from "@/api/types";
import { type GrowthGroup } from "./lineage";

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
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  function toggle(key: string) {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }
  const ids = chosen.map((r) => r.id);
  function stay(row: Lineage, group: GrowthGroup) {
    const nested = group.kind === "批次" && group.aggregate;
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
            {nested ? (
              row.pond ? (
                <PondCode code={row.pond} />
              ) : (
                "池位未登記"
              )
            ) : (
              row.name || "未登記批次"
            )}
            {last && <time title={last.day + " 均重"}>{last.grams.toFixed(2)} g</time>}
          </b>
          {!nested && group.kind !== "家系" && (
            <small>
              <Dna size={13} aria-hidden />
              家系 {row.family || "未登記"}
            </small>
          )}
          <small>
            {!nested && (
              <>
                <MapPin size={13} aria-hidden />
                {row.pond ? <PondCode code={row.pond} /> : "池位未登記"}
              </>
            )}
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
  function branch(group: GrowthGroup) {
    if (!group.aggregate) return stay(group.items[0], group);
    const { key, items, batches } = group;
    return (
      <GrowthBranch
        key={key}
        group={group}
        open={expanded.has(key)}
        active={active === key}
        containsSelection={
          items.some((r) => ids.includes(r.id)) || !!batches?.some((b) => b.key === active)
        }
        toggle={() => toggle(key)}
        select={() => select([], key)}
      >
        {batches ? batches.map(branch) : items.map((row) => stay(row, group))}
      </GrowthBranch>
    );
  }
  return (
    <section className="lineage-list">
      <h2>
        {label} <small>{entries.length}</small>
        <small className="weight-heading">最近均重</small>
      </h2>
      <GrowthWindow entries={entries}>{branch}</GrowthWindow>
    </section>
  );
}
