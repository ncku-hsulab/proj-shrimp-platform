import { extent } from "@/components/trendWindow";
import { RangeTrend } from "@/components/RangeTrend";
import { useMemo } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, Check, Plus } from "lucide-react";
import { Segments, Selector } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { useJump } from "@/hooks/useJump";
import type { Lineage } from "@/api/types";
import { Empty } from "@/components/States";
import { growth, groupLineages, modes, type Mode } from "./lineage";
import "./lineage.css";

type Focus = { mode: Mode; search: string; group?: string; ids?: string[]; limit?: number };
export function FamilyGrowth({ rows, byPond = false }: { rows: Lineage[]; byPond?: boolean }) {
  const { site } = useApp();
  const span = extent(rows.flatMap((row) => row.points.map((p) => p.day)));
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
      {span.start && (
        <p className="lineage-span">
          全場秤重紀錄　{span.start} 至 {span.end}
        </p>
      )}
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
        <input
          type="search"
          aria-label="搜尋子代"
          placeholder="家系、眼標、基因、批次或池號"
          value={search}
          onChange={(e) => set({ mode, search: e.target.value })}
        />
      </div>
      {!current ? (
        <Empty title={search ? "沒有符合的批次" : "尚無子代資料"} />
      ) : (
        <div className="lineage-body">
          <section className="lineage-list">
            <h2>{all ? "全部" + label : label + "　" + current[0]}</h2>
            {list.slice(0, limit).map((row) => {
              const i = chosen.indexOf(row);
              return (
                <div className="lineage-row" key={row.id} data-active={i >= 0 || undefined}>
                  <button aria-pressed={i >= 0} onClick={() => select([row.id])}>
                    <b>{row.name}</b>
                    <small>
                      {[
                        (all || mode !== "family") && row.family,
                        row.generation,
                        row.pond,
                        row.points.length ? row.points.length + " 次秤重" : "尚無秤重",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                    {row.points.length > 0 && (
                      <small>
                        {row.points[0].day}
                        {row.points.length > 1 && " 至 " + row.points.at(-1)?.day}
                      </small>
                    )}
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
            <h2>{chosen.length > 1 ? "子代比較" : chosen[0].name}</h2>
            {chosen.some((r) => r.points.length > 0) ? (
              <RangeTrend
                summary={({ start, end }) =>
                  chosen.map((row) => (
                    <Summary
                      key={row.id}
                      row={{
                        ...row,
                        points: row.points.filter((p) => p.day >= start && p.day <= end),
                      }}
                      compare={chosen.length > 1}
                    />
                  ))
                }
                label="子代平均體重"
                height={246}
                unit="g／尾"
                decimals={2}
                series={chosen.map((r, i) => ({
                  name: [r.name, r.pond, chosen.length > 1 ? "組 " + (i + 1) : ""]
                    .filter(Boolean)
                    .join(" · "),
                  points: r.points.map((x) => ({ date: x.day, value: x.grams })),
                }))}
              />
            ) : (
              <>
                {" "}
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

function Summary({ row, compare }: { row: Lineage; compare: boolean }) {
  const { first, last, adg, gain, days } = growth(row);
  const jump = useJump();
  const { site } = useApp();
  return (
    <div className="lineage-summary">
      <div>
        {[
          compare && row.name,
          row.family,
          row.generation,
          row.mother && "母蝦 " + row.mother,
          row.genes && (row.batchId || site === "hualien" ? "基因 " : "家系特性 ") + row.genes,
          row.pond,
        ]
          .filter(Boolean)
          .join(" · ")}
      </div>
      {first && last && (
        <dl>
          <div>
            <dt>最近均重</dt>
            <dd>
              {last.grams.toFixed(2)} <small>g／尾</small>
            </dd>
          </div>
          <div>
            <dt>日增重</dt>
            <dd>
              {adg === undefined ? "—" : adg.toFixed(3)} <small>g／日</small>
            </dd>
          </div>
          <div>
            <dt>期間增幅</dt>
            <dd>{gain === undefined ? "—" : gain.toFixed(1) + "%"}</dd>
          </div>
        </dl>
      )}
      {last && (
        <small>{days ? first.day + " 至 " + last.day + " · " + days + " 天" : last.day}</small>
      )}
      <small>
        {row.source}{" "}
        {row.batchId && (
          <button className="inline-link" onClick={() => jump.batch(row.batchId!)}>
            批次追溯 <ArrowUpRight size={14} />
          </button>
        )}
      </small>
    </div>
  );
}
