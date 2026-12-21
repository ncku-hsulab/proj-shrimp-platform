import { readableBatch, lineageLabel } from "./batchLabel";
import { isHualienArchive } from "./HualienComparison";
import { weightSeries } from "./familyWeights";
import { FamilyOverview } from "./FamilyOverview";
import { RangeTrend } from "@/components/RangeTrend";
import { useMemo, useState, useEffect } from "react";
import { motion, useReducedMotion } from "motion/react";
import { useCompact } from "@/hooks/useCompact";
import { FilterSheet } from "@/components/FilterSheet";
import { BatchList } from "./BatchList";
import { Search } from "lucide-react";
import { Segments, Selector } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { LineageTitle, Summary } from "./LineageTitle";
import type { Lineage } from "@/api/types";
import { Empty } from "@/components/States";
import { growthGroups, groupLineages, modes, type Mode } from "./lineage";
import "./lineage.css";

type Focus = { mode: Mode; search: string; group?: string; ids?: string[]; active?: string };
type Finder = Pick<Focus, "mode" | "search">;
const modePicker = (value: Mode, choose: (next: Mode) => void) => (
  <Segments name="查找方式" indicator="capsule" items={modes} choose={choose} value={value} />
);
function SearchLineage({ value, change }: { value: string; change: (next: string) => void }) {
  return (
    <label className="lineage-search">
      <Search size={16} aria-hidden />
      <input
        type="search"
        aria-label="搜尋子代"
        placeholder="搜尋家系、眼標、批次或池號"
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}

export function FamilyGrowth({ rows, byPond = false }: { rows: Lineage[]; byPond?: boolean }) {
  const { site } = useApp();
  const [focus, set] = useWorkspaceState<Focus>((byPond ? "pondGrowth/" : "familyGrowth/") + site, {
    mode: byPond ? "pond" : "family",
    search: "",
  });
  const { mode, search } = focus;
  const compact = useCompact();
  const local = useMemo(
    () => (site === "annan" ? rows.filter((r) => !isHualienArchive(r)) : rows),
    [rows, site],
  );
  const groups = useMemo(() => groupLineages(local, mode, search), [local, mode, search]);
  const entries = useMemo(
    () =>
      growthGroups(
        focus.group && focus.group !== "*"
          ? groups.filter(([name]) => name === focus.group)
          : groups,
        mode,
      ),
    [groups, mode, focus.group],
  );
  const current =
    entries.find((e) => e.key === focus.active) ??
    entries.flatMap((e) => e.batches ?? []).find((batch) => batch.key === focus.active) ??
    entries.find((e) => e.items.some((r) => r.points.length > 1)) ??
    entries[0];
  const selected = focus.ids?.map((id) => local.find((r) => r.id === id)).filter((r) => !!r) ?? [];
  const overview = current?.aggregate && !selected.length;
  const chosen = selected.length ? selected : (current?.items.slice(0, 1) ?? []);
  const split = chosen.some((row) =>
    row.points.some((p) => p.sex === "male" || p.sex === "female"),
  );
  const selection = overview ? current.key : chosen.map((r) => r.id).join("|");

  const label = modes.find((m) => m.value === mode)?.label;
  const height = useChartHeight(chosen.length);
  const reduced = useReducedMotion();
  const [pondFocus, choosePond] = useState({ key: "", id: "" });
  function select(ids: string[], active = current.key) {
    choosePond({ key: "", id: "" });
    set({ ...focus, ids, active });
    if (window.matchMedia("(max-width: 960px)").matches) {
      requestAnimationFrame(() =>
        window.scrollTo({ top: 0, behavior: reduced ? "instant" : "smooth" }),
      );
    }
  }
  return (
    <div className="lineage">
      <div className="lineage-tools" data-compact={compact || undefined}>
        {byPond ? (
          <h2>各池歷史秤重</h2>
        ) : (
          !compact && modePicker(mode, (next) => set({ mode: next, search }))
        )}
        <Selector
          aria-label={"選擇" + label}
          value={focus.group ?? "*"}
          onValueChange={(group) => set({ mode, search, group: group === "*" ? undefined : group })}
        >
          <option value="*">全部{label}</option>
          {groups.map(([key, group]) => (
            <option key={key} value={key}>
              {mode === "name"
                ? lineageLabel(group[0])
                : mode === "mother"
                  ? readableBatch(key)
                  : key}
            </option>
          ))}
        </Selector>
        {compact ? (
          <FilterSheet<Finder>
            title="查找子代"
            label="查找方式與搜尋"
            className="lineage-find"
            count={Number(!!search.trim()) + Number(!byPond && mode !== "family")}
            value={{ mode, search }}
            reset={{ mode: byPond ? "pond" : "family", search: "" }}
            apply={(next) => set(next)}
          >
            {(draft, update) => (
              <div className="stack span">
                {!byPond && modePicker(draft.mode, (next) => update({ mode: next }))}
                <SearchLineage value={draft.search} change={(next) => update({ search: next })} />
              </div>
            )}
          </FilterSheet>
        ) : (
          <SearchLineage value={search} change={(next) => set({ mode, search: next })} />
        )}
      </div>
      {!current ? (
        <Empty title={search ? "沒有符合的批次" : "尚無子代資料"} />
      ) : (
        <div className="lineage-body">
          <BatchList
            key={JSON.stringify([mode, search, focus.group])}
            entries={entries}
            label={label!}
            chosen={overview ? [] : chosen}
            active={overview ? current.key : undefined}
            select={select}
          />
          <motion.section
            key={selection}
            aria-label="成長分析明細"
            className="lineage-chart"
            initial={reduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16 }}
          >
            {overview ? (
              <FamilyOverview
                focus={pondFocus.key === current.key ? pondFocus.id : ""}
                setFocus={(id) => choosePond({ key: current.key, id })}
                archive={rows}
                local={local}
                onBatch={(key) => select([], key)}
                group={current}
                filtered={!!search.trim()}
                height={height}
              />
            ) : (
              <>
                {chosen.length > 1 ? <h2>子代比較</h2> : <LineageTitle row={chosen[0]} />}
                {chosen.some((r) => r.points.length > 0) ? (
                  split ? (
                    <RangeTrend
                      label="分性別平均體重"
                      height={height}
                      unit="g／尾"
                      decimals={2}
                      series={chosen.flatMap((row) =>
                        weightSeries([row]).map((line) => ({
                          ...line,
                          name: [lineageLabel(row), row.pond, line.name].join(" · "),
                        })),
                      )}
                    />
                  ) : (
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
                        name:
                          chosen.length > 1
                            ? [i + 1, lineageLabel(r), r.pond].join(" · ")
                            : "平均體重",
                        points: r.points.map((x) => ({ date: x.day, value: x.grams })),
                      }))}
                    />
                  )
                ) : (
                  <>
                    {chosen.map((row) => (
                      <Summary key={row.id} row={row} compare={chosen.length > 1} />
                    ))}
                    <Empty title="尚無可歸屬此批次的均重" />
                  </>
                )}
              </>
            )}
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
      const available = window.innerHeight - 477 - (count - 1) * 108;
      setHeight(window.innerWidth <= 960 ? 220 : Math.max(190, Math.min(510, available)));
    }
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [count]);
  return height;
}
