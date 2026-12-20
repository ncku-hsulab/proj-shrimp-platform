import { FamilyOverview } from "./FamilyOverview";
import { familyWeights } from "./familyWeights";
import { RangeTrend } from "@/components/RangeTrend";
import { useMemo, useState, useEffect } from "react";
import { motion, useReducedMotion } from "motion/react";
import { BatchList } from "./BatchList";
import { Search } from "lucide-react";
import { Segments, Selector } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { LineageTitle, Summary } from "./LineageTitle";
import type { Lineage } from "@/api/types";
import { Empty } from "@/components/States";
import { batchRows, groupLineages, modes, type Mode } from "./lineage";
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
  const family = mode === "family" && !all ? (current?.[0] ?? "") : "";
  const points = useMemo(() => familyWeights(current?.[1] ?? [], family), [current, family]);
  const overview =
    points.length > 0 &&
    !selected.length &&
    (focus.ids?.length === 0 || list.filter((row) => row.points.length).length > 1);
  const batches = batchRows(list, mode);
  const first = batches
    .slice(0, limit)
    .flatMap((b) => b.items)
    .find((row) => row.points.length > 1);
  const chosen = selected.length ? selected : first ? [first] : list.slice(0, 1);
  const label = modes.find((m) => m.value === mode)?.label;
  const height = useChartHeight(chosen.length);
  const reduced = useReducedMotion();
  function select(ids: string[]) {
    set({ ...focus, ids });
    if (window.matchMedia("(max-width: 950px)").matches) {
      requestAnimationFrame(() =>
        window.scrollTo({ top: 0, behavior: reduced ? "instant" : "smooth" }),
      );
    }
  }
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
              {key} ·{" "}
              {mode === "name"
                ? new Set(group.map((r) => r.pond)).size + " 池"
                : batchRows(group, mode).length + (mode === "pond" ? " 段" : " 批")}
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
          <BatchList
            batches={batches}
            mode={mode}
            chosen={overview ? [] : chosen}
            hasOverview={points.length > 0}
            limit={limit}
            select={select}
            more={() => set({ ...focus, limit: limit + 12 })}
          />
          <motion.section
            key={overview ? "family/" + family : chosen.map((r) => r.id).join("|")}
            className="lineage-chart"
            initial={reduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16 }}
          >
            {overview ? (
              <FamilyOverview
                family={family}
                filtered={!!search.trim()}
                points={points}
                height={height}
              />
            ) : (
              <>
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
                    height={height}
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
              </>
            )}{" "}
          </motion.section>
        </div>
      )}
    </div>
  );
}

// Reserve room for the filter, batch identity, metrics and legend.
// A tall desktop can use more plotting space without stretching mobile charts.
function useChartHeight(count: number) {
  const [height, setHeight] = useState(246);
  useEffect(() => {
    function resize() {
      const available = window.innerHeight - 430 - (count - 1) * 108;
      setHeight(window.innerWidth <= 950 ? 220 : Math.max(190, Math.min(510, available)));
    }
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [count]);
  return height;
}
