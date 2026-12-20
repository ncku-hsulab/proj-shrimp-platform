import { RangeTrend } from "@/components/RangeTrend";
import { useMemo } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Check, Plus, Search, MapPin } from "lucide-react";
import { Segments, Selector } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { LineageTitle, Summary } from "./LineageTitle";
import type { Lineage } from "@/api/types";
import { Empty } from "@/components/States";
import { groupLineages, modes, type Mode } from "./lineage";
import "./lineage.css";

type Focus = { mode: Mode; search: string; group?: string; ids?: string[]; limit?: number };
export function FamilyGrowth({ rows, byPond = false }: { rows: Lineage[]; byPond?: boolean }) {
  const { site } = useApp();
  const [focus, set] = useWorkspaceState<Focus>((byPond ? "pondGrowth/" : "familyGrowth/") + site, {
    mode: byPond ? "pond" : "family",
    search: "",
  });
  const { mode, search, limit = 12 } = focus;
  const groups = useMemo(() => groupLineages(rows, mode, search), [rows, mode, search]);
  const current =
    groups.find(([key]) => key === focus.group) ??
    groups.find(([, items]) => items.some((row) => row.points.length > 1)) ??
    groups[0];
  const all = focus.group === "*";
  const list = all ? groups.flatMap(([, rows]) => rows) : (current?.[1] ?? []);
  const selected = focus.ids?.map((id) => list.find((x) => x.id === id)).filter((x) => !!x) ?? [];
  const first = list.slice(0, limit).find((row) => row.points.length > 1);
  const chosen = selected.length ? selected : first ? [first] : list.slice(0, 1);
  const label = modes.find((m) => m.value === mode)?.label;
  const reduced = useReducedMotion();
  function select(ids: string[]) {
    set({ ...focus, ids });
    if (window.matchMedia("(max-width: 950px)").matches) {
      requestAnimationFrame(() =>
        window.scrollTo({ top: 0, behavior: reduced ? "instant" : "smooth" }),
      );
    }
  }
  const compare = (row: Lineage) => {
    const ids = chosen.map((x) => x.id);
    select(ids.includes(row.id) ? ids.filter((id) => id !== row.id) : [...ids, row.id]);
  };
  return (
    <div className="lineage">
      <div className="lineage-tools">
        {byPond ? (
          <h2>各池歷史秤重</h2>
        ) : (
          <Segments
            name="查找方式"
            indicator="capsule"
            items={modes}
            choose={(mode) => set({ mode, search })}
            value={mode}
          />
        )}
        <Selector
          aria-label={"選擇" + label}
          value={all ? "*" : (current?.[0] ?? "")}
          onValueChange={(group) => set({ mode, search, group })}
        >
          <option value="*">全部{label}</option>
          {groups.map(([key, group]) => (
            <option key={key} value={key}>
              {key} · {group.length} 組
            </option>
          ))}
        </Selector>
        <label className="lineage-search">
          <Search size={16} aria-hidden />
          <input
            type="search"
            aria-label="搜尋子代"
            placeholder="搜尋子代"
            value={search}
            onChange={(e) => set({ mode, search: e.target.value })}
          />
        </label>
      </div>
      {!current ? (
        <Empty title={search ? "沒有符合的批次" : "尚無子代資料"} />
      ) : (
        <div className="lineage-body">
          <section className="lineage-list">
            <h2>
              批次 <small>{list.length}</small>
            </h2>
            {list.slice(0, limit).map((row) => {
              const i = chosen.indexOf(row);
              return (
                <div className="lineage-row" key={row.id} data-active={i >= 0 || undefined}>
                  <button aria-pressed={i >= 0} onClick={() => select([row.id])}>
                    <b>{row.name}</b>
                    <small>
                      <MapPin size={13} aria-hidden />
                      {row.pond}
                      <span>{row.points.length ? row.points.length + " 次秤重" : "尚無秤重"}</span>
                    </small>
                  </button>
                  {list.length > 1 && (
                    <button
                      aria-label={(i >= 0 ? "取消比較 " : "加入比較 ") + row.name}
                      disabled={
                        i >= 0
                          ? chosen.length === 1
                          : chosen.length >= 3 || !row.points.length || !chosen[0]?.points.length
                      }
                      onClick={() => compare(row)}
                    >
                      {i >= 0 ? <Check size={17} /> : <Plus size={17} />}
                    </button>
                  )}
                </div>
              );
            })}
            {list.length > limit && (
              <button className="inline-link" onClick={() => set({ ...focus, limit: limit + 12 })}>
                顯示更多（剩 {list.length - limit} 組）
              </button>
            )}
          </section>
          <motion.section
            key={chosen.map((r) => r.id).join("|")}
            className="lineage-chart"
            initial={reduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16 }}
          >
            {chosen.length > 1 ? <h2>子代比較</h2> : <LineageTitle row={chosen[0]} />}
            {chosen.some((r) => r.points.length > 0) ? (
              <RangeTrend
                summary={({ start, end }) =>
                  chosen.map((row) => (
                    <Summary
                      key={row.id}
                      row={row}
                      range={{ start, end }}
                      compare={chosen.length > 1}
                    />
                  ))
                }
                label="子代平均體重"
                height={246}
                unit="g／尾"
                decimals={2}
                series={chosen.map((r, i) => ({
                  name: chosen.length > 1 ? [i + 1, r.name, r.pond].join(" · ") : "平均體重",
                  points: r.points.map((x) => ({ date: x.day, value: x.grams })),
                }))}
              />
            ) : (
              <>
                {chosen.map((row) => (
                  <Summary key={row.id} row={row} compare={chosen.length > 1} />
                ))}
                <Empty title="尚無可歸屬此批次的均重" />
              </>
            )}
          </motion.section>
        </div>
      )}
    </div>
  );
}
