import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ArrowUpRight, ChevronRight, Download, History, MapPin } from "lucide-react";
import { Button, Trend } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { useJump } from "@/hooks/useJump";
import { RosterPager, useRosterPage } from "@/components/RosterPager";
import { SearchBox, Segments } from "@/components/FarmControls";
import { Empty, Loading, Problem } from "@/components/States";
import type { Batch, Trace } from "@/api/types";
import { fmt, pondName, sexNames, sites } from "@/lib/farm";
import { formatTime, shortDate } from "@/lib/time";
import { saveJson } from "@/lib/download";
import { ProfileHistory } from "./ProfileHistory";
import { TraceFlow } from "./TraceFlow";
import { groupLegs, movementLabels } from "./flow";
import "./trace.css";
export { groupLegs } from "./flow";

export function Batches() {
  const { board, queries, client, user, site } = useApp();
  const [focus, setFocus] = useWorkspaceState("focusBatch/" + site, "");
  const [needle, setNeedle] = useWorkspaceState("batchSearch/" + site, "");
  const [stage, setStage] = useWorkspaceState<"all" | "cross">("batchList/" + site, "all");
  const cross = useMemo(() => new Set(board.shipments.map((x) => x.batchId)), [board.shipments]);
  const ranked = useMemo(
    () =>
      board.batches
        .filter((b) => !board.batchSites || board.batchSites[b.id ?? ""]?.includes(site))
        .toSorted((a, b) => {
          const rank = (x: Batch) => (x.n5 ? 2 : cross.has(x.id ?? "") ? 1 : 0);
          return rank(b) - rank(a);
        }),
    [board.batches, board.batchSites, site, cross],
  );
  const filtered = ranked.filter((b) => {
    if (stage === "cross" && !cross.has(b.id ?? "")) return false;
    return [b.name, b.mother, b.father, b.family, b.generation, b.genes, b.raw]
      .join(" ")
      .toLowerCase()
      .includes(needle.trim().toLowerCase());
  });
  const chosen = filtered.find((x) => x.id === focus) ?? filtered[0];
  const page = useRosterPage(
    filtered.length,
    chosen ? filtered.indexOf(chosen) : 0,
    [site, stage, chosen?.id, needle].join(":"),
  );
  function selectBatch(id: string) {
    page.turn();
    setFocus(id);
  }
  const trace = useQuery(queries.trace(chosen?.id ?? ""));
  const jump = useJump();
  if (!ranked.length)
    return (
      <>
        <div className="page-head compact-heading">
          <h1>批次追溯</h1>
        </div>
        <div className="panel">
          <Empty title="尚無批次" detail="放養或育苗分配後，即可查詢批次去向。" />
        </div>
      </>
    );
  return (
    <>
      <div className="page-head compact-heading trace-page-head">
        <h1>批次追溯</h1>
        {chosen && (
          <div className="actions">
            <Button onClick={() => jump.records({ batch: chosen.id })}>
              <History size={16} />
              相關紀錄
            </Button>
            <Button
              className="condense"
              title="匯出履歷"
              disabled={!trace.data}
              onClick={() =>
                saveJson((user.demo ? "示範_" : "") + "批次_" + chosen.name, {
                  demo: user.demo,
                  batch: chosen,
                  trace: trace.data,
                  shipments: board.shipments.filter((x) => x.batchId === chosen.id),
                })
              }
            >
              <Download size={16} />
              <span>匯出履歷</span>
            </Button>
          </div>
        )}
      </div>
      <div className="trace-grid">
        <aside className="batch-list" aria-label="批次名冊">
          <div className="batch-filters">
            <SearchBox
              value={needle}
              onChange={(value) => {
                page.turn();
                setNeedle(value);
              }}
              placeholder="批次、家系或眼標"
              onEnter={() => {
                if (filtered[0]?.id) selectBatch(filtered[0].id);
              }}
            />
            <Segments
              value={stage}
              indicator="capsule"
              name="批次類型"
              choose={(stage) => {
                page.turn();
                setStage(stage);
              }}
              items={[
                { value: "all", label: "全部批次" },
                { value: "cross", label: "跨場移交" },
              ]}
            />
          </div>
          <div className="batch-page">
            <span className="fine">批次名冊</span>
            {filtered.length > page.size ? (
              <RosterPager page={page} label="批次" />
            ) : (
              <span className="fine">{filtered.length} 批</span>
            )}
          </div>
          <div className="batch-menu roster-page" key={page.start}>
            {filtered.slice(page.start, page.end).map((b) => (
              <button
                key={b.id}
                type="button"
                aria-pressed={chosen?.id === b.id}
                onFocus={() => void client.prefetchQuery(queries.trace(b.id ?? ""))}
                onClick={() => selectBatch(b.id ?? "")}
              >
                <span>
                  <strong>{b.name}</strong>
                  <small>
                    {[b.family, b.generation, b.stage].filter(Boolean).join(" · ") || "家系未填"}
                  </small>
                </span>
                <ChevronRight size={15} />
              </button>
            ))}
          </div>
        </aside>
        {chosen ? (
          <div className="stack trace-main">
            <section className="panel">
              <header className="section-head trace-heading">
                <div>
                  <h2>{chosen.name}</h2>
                  <span className="fine">
                    {[chosen.family, chosen.generation, chosen.stage].filter(Boolean).join(" · ")}
                  </span>
                </div>
                {cross.has(chosen.id ?? "") && <span className="chip good">跨場批次</span>}
              </header>
              {trace.data && chosen.id && <TraceFlow trace={trace.data} batch={chosen.id} />}
              <details className="trace-identity">
                <summary>
                  <ChevronRight size={15} aria-hidden="true" />
                  親本與批次識別
                </summary>
                <dl className="trace-meta">
                  {[
                    ["家系", chosen.family],
                    ["代數", chosen.generation],
                    ["基因", chosen.genes],
                    ["母蝦眼標", chosen.mother],
                    ["父系／公蝦", chosen.father],
                    ["產卵日", chosen.spawnDate],
                    ["交配方式", chosen.method],
                    ["起始階段", chosen.stage],
                    ["原始識別", chosen.raw],
                  ].map(([name, v]) => (
                    <div key={name}>
                      <dt>{name}</dt>
                      <dd>{v || "—"}</dd>
                    </div>
                  ))}
                </dl>
                {trace.data?.profiles && trace.data.profiles.length > 1 && (
                  <ProfileHistory versions={trace.data.profiles} />
                )}
              </details>
            </section>
            {trace.isError ? (
              <Problem error={trace.error} retry={() => void trace.refetch()} />
            ) : trace.data ? (
              <TracePanel trace={trace.data} batch={chosen} />
            ) : (
              <Loading />
            )}
          </div>
        ) : (
          <section className="panel">
            <Empty title="沒有相符的批次" detail="請調整搜尋文字或批次類型。" />
          </section>
        )}
      </div>
    </>
  );
}
function TracePanel({ trace: t, batch }: { trace: Trace; batch: Batch }) {
  const jump = useJump();
  const { board } = useApp();
  const [scope, setScope] = useWorkspaceState<"batch" | "pond">("traceScope", "batch");
  const chart = t.stays.flatMap((stay) => {
    const values = stay.samples.filter((s) => s.scope === scope);
    return Array.from(new Set(values.map((x) => x.sex))).map((sex) => ({
      name:
        pondName(stay.site, stay.pond) +
        (sex === "mixed" ? "" : " · " + sexNames[sex as keyof typeof sexNames]),
      points: values.filter((x) => x.sex === sex).map((x) => ({ date: x.at, value: x.weightG })),
    }));
  });
  const groups = groupLegs(t.legs);
  return (
    <>
      <section className="panel">
        <div className="section-head wrap">
          <h2>各池成長比較</h2>
          <Segments
            name="比較範圍"
            value={scope}
            choose={setScope}
            items={[
              { value: "batch", label: "指定批次" },
              { value: "pond", label: "整池參考" },
            ]}
          />
        </div>
        <div className="trace-chart">
          {chart.length ? (
            <Trend series={chart} label="兩場抽樣均重比較" unit="g／尾" height={225} />
          ) : (
            <Empty
              title={scope === "batch" ? "尚無指定這一批的秤重" : "尚無占缸期間的整池秤重"}
              detail={
                scope === "batch"
                  ? "可切到「整池參考」查看同期池況。"
                  : "只有明確登記整池的秤重才會列出。"
              }
            />
          )}
          {chart.length > 0 && scope === "pond" && (
            <p className="fine">整池平均可能包含其他批次，僅供參考。</p>
          )}
        </div>
      </section>
      <section className="panel">
        <div className="section-head">
          <h2>群體去向</h2>
          <span className="fine">扣除轉為個體的尾數</span>
        </div>
        <div className="inset destinations">
          {t.stays.map((x) => (
            <button
              type="button"
              title="查看此池期報表"
              key={x.cycleId}
              onClick={() => {
                const p = board.ponds.find((p) => p.site === x.site && p.code === x.pond);
                if (p) jump.report(p, x.cycleId);
              }}
            >
              <span className="sr-only">查看池期報表</span>
              <div>
                <span>
                  <MapPin size={13} /> {sites[x.site]}
                </span>
                <b>
                  {x.pond}
                  <ArrowUpRight size={14} />
                </b>
              </div>
              <div>
                <span>{shortDate(x.first)} 起</span>
                <b>{fmt(x.count)} 尾</b>
              </div>
            </button>
          ))}
        </div>
        {batch.n5 ? (
          <div className="nursery-summary">
            <dl className="trace-meta">
              <div>
                <dt>N5 數量</dt>
                <dd>{fmt(batch.n5)}</dd>
              </div>
              <div>
                <dt>安南留種</dt>
                <dd>{fmt(t.retained)}</dd>
              </div>
              <div>
                <dt>花蓮送出</dt>
                <dd>{fmt(t.sent)}</dd>
              </div>
              <div>
                <dt>育苗活存率</dt>
                <dd>
                  {fmt(t.survival)}
                  {t.survival !== undefined ? "%" : ""}
                </dd>
              </div>
            </dl>
            <p className="fine">
              {t.survivalReason || "以安南留種與花蓮送出的合計除以 N5 數量。收方實收數另列。"}
            </p>
          </div>
        ) : null}
      </section>
      <section className="panel">
        <div className="section-head">
          <h2>批次異動</h2>
          <span className="fine">{groups.length} 筆</span>
        </div>
        <ol className="trace-steps">
          {groups.map((group) => {
            const leg = group[0];
            return (
              <li key={leg.eventId}>
                <time>{formatTime(leg.at)}</time>
                <span className="chip">{movementLabels[leg.reason] ?? leg.reason}</span>
                <div className="leg-lines">
                  {group.map((l, index) => (
                    <span key={index}>
                      {index > 0 &&
                        (group[index - 1].delta < 0 && l.delta > 0 ? (
                          <ArrowRight size={14} />
                        ) : (
                          "、"
                        ))}
                      <button
                        type="button"
                        className="inline-link"
                        onClick={() => jump.pond(l.site, l.pond)}
                      >
                        {pondName(l.site, l.pond)}
                      </button>
                      {l.sex !== "mixed" && sexNames[l.sex as keyof typeof sexNames]}{" "}
                      <b>
                        {l.delta > 0 ? "+" : ""}
                        {fmt(l.delta)}
                      </b>{" "}
                      尾
                    </span>
                  ))}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}
