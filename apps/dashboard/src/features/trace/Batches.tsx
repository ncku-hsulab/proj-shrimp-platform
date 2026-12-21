import { BarSlot, PageTitle } from "@/app/HeaderActions";
import { PastBatches } from "@/components/HistoricalLedger";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Download, History } from "lucide-react";
import { Button } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { useJump } from "@/hooks/useJump";
import { RosterPager, useRosterPage } from "@/components/RosterPager";
import { SearchBox, Segments } from "@/components/FarmControls";
import { Empty, Loading, Problem } from "@/components/States";
import type { Batch } from "@/api/types";
import { saveJson } from "@/lib/download";
import { BatchIdentity } from "./BatchIdentity";
import { TraceOverview } from "./TraceOverview";
import { Growth, Movements } from "./TraceSections";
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
  const places = useMemo(() => {
    const index = new Map<string, Set<string>>();
    for (const pond of board.ponds) {
      if (pond.site !== site) continue;
      for (const holding of pond.holdings) {
        if (holding.count <= 0) continue;
        const codes = index.get(holding.batchId) ?? new Set<string>();
        codes.add(pond.code);
        index.set(holding.batchId, codes);
      }
    }
    return index;
  }, [board.ponds, site]);
  const [view, setView] = useWorkspaceState<"flow" | "history" | "growth">(
    "traceView/" + site,
    "flow",
  );
  const filtered = ranked.filter((b) => {
    if (stage === "cross" && !cross.has(b.id ?? "")) return false;
    return [
      b.name,
      b.mother,
      b.father,
      b.family,
      b.generation,
      b.genes,
      b.raw,
      b.id,
      ...(places.get(b.id ?? "") ?? []),
    ]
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
  const [past, setPast] = useState(false);
  if (user.archive && (past || !ranked.length))
    return <PastBatches key={site} back={ranked.length ? () => setPast(false) : undefined} />;
  if (!ranked.length)
    return (
      <>
        <div className="page-head compact-heading">
          <PageTitle>批次追溯</PageTitle>
        </div>
        <div className="panel">
          <Empty title="尚無批次" detail="放養或育苗分配後，即可查詢批次去向。" />
        </div>
      </>
    );
  return (
    <>
      <div className="page-head compact-heading trace-page-head">
        <PageTitle>批次追溯</PageTitle>
        {chosen && (
          <BarSlot id="header-actions">
            <div className="actions">
              {user.archive && <Button onClick={() => setPast(true)}>歷史批次</Button>}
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
          </BarSlot>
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
              placeholder="批次、家系、眼標或池號"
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
                    {[b.family, ...(places.get(b.id ?? "") ?? [b.generation, b.stage])]
                      .filter(Boolean)
                      .join(" · ") || "家系未填"}
                  </small>
                </span>
                <ChevronRight size={15} />
              </button>
            ))}
          </div>
        </aside>
        {chosen ? (
          <div className="trace-main">
            <header className="trace-heading sticky-edge">
              <div>
                <h2>{chosen.name}</h2>
                <span className="fine">
                  {[chosen.family, chosen.generation, chosen.stage].filter(Boolean).join(" · ")}
                </span>
              </div>
              <Segments
                indicator="capsule"
                name="追溯內容"
                value={view}
                choose={setView}
                items={[
                  { value: "flow", label: "流向" },
                  { value: "history", label: "異動" },
                  { value: "growth", label: "成長" },
                ]}
              />
            </header>
            <div key={chosen.id}>
              <BatchIdentity chosen={chosen} trace={trace.data} />
              <div className="trace-content" key={view}>
                {trace.isError ? (
                  <Problem error={trace.error} retry={() => void trace.refetch()} />
                ) : !trace.data ? (
                  <Loading />
                ) : view === "flow" ? (
                  <TraceOverview trace={trace.data} batch={chosen} />
                ) : view === "history" ? (
                  <Movements trace={trace.data} batch={chosen.id ?? ""} />
                ) : (
                  <Growth trace={trace.data} />
                )}
              </div>
            </div>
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
