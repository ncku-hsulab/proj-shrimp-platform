import { Check, MapPin, Plus } from "lucide-react";
import { Disclosure } from "@ui";
import type { Lineage } from "@/api/types";
import type { batchRows, Mode } from "./lineage";
import "./batch-list.css";

type Props = {
  batches: ReturnType<typeof batchRows>;
  mode: Mode;
  chosen: Lineage[];
  hasOverview: boolean;
  limit: number;
  select: (ids: string[]) => void;
  more: () => void;
};

export function BatchList({ batches, mode, chosen, hasOverview, limit, select, more }: Props) {
  const canCompare = batches.length > 1 || batches[0]?.items.length > 1;
  const ids = chosen.map((row) => row.id);
  function entry(row: Lineage, nested: boolean, repeat: boolean) {
    const active = ids.includes(row.id);
    const label = [row.name, row.pond, repeat && row.points[0]?.day].filter(Boolean).join(" ");
    return (
      <div key={row.id} className="lineage-row" data-active={active || undefined}>
        <button aria-pressed={active} aria-label={label} onClick={() => select([row.id])}>
          {!nested && <b>{row.name}</b>}
          <small>
            <MapPin size={13} aria-hidden />
            {row.pond}
            {repeat && row.points[0] && <time>{row.points[0].day}</time>}
            <span>{row.points.length ? row.points.length + " 次秤重" : "尚無秤重"}</span>
          </small>
        </button>
        {canCompare && chosen.length > 0 && (
          <button
            aria-label={(active ? "取消比較 " : "加入比較 ") + label}
            disabled={
              active
                ? chosen.length === 1
                : chosen.length >= 3 || !row.points.length || !chosen[0]?.points.length
            }
            onClick={() => select(active ? ids.filter((id) => id !== row.id) : [...ids, row.id])}
          >
            {active ? <Check size={17} /> : <Plus size={17} />}
          </button>
        )}
      </div>
    );
  }
  return (
    <section className="lineage-list">
      <h2>
        {mode === "pond" ? "池段" : "批次"} <small>{batches.length}</small>
      </h2>
      {hasOverview && (
        <div className="lineage-row" data-active={!ids.length || undefined}>
          <button aria-pressed={!ids.length} onClick={() => select([])}>
            <b>家系整體均重</b>
          </button>
        </div>
      )}
      {batches.slice(0, limit).map(({ key, items }) => {
        if (items.length === 1) return entry(items[0], false, mode === "pond");
        const ponds = new Set(items.map((r) => r.pond));
        const selected = items.filter((r) => ids.includes(r.id));
        return (
          <Disclosure
            key={key}
            className="batch-stays"
            initial={!!selected.length}
            label={items[0].name}
            summary={selected.length ? selected.map((r) => r.pond).join("、") : ponds.size + " 池"}
          >
            {items.map((r) =>
              entry(
                r,
                true,
                items.some((other) => other !== r && other.pond === r.pond),
              ),
            )}
          </Disclosure>
        );
      })}
      {batches.length > limit && (
        <button className="inline-link" onClick={more}>
          顯示更多（剩 {batches.length - limit} 組）
        </button>
      )}
    </section>
  );
}
