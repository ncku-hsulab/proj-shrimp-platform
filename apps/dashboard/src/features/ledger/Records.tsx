import { useCompact } from "@/hooks/useCompact";
import { BarSlot, PageTitle } from "@/app/HeaderActions";
import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Button, Segments } from "@ui";
import { Download, ClipboardList, Files } from "lucide-react";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import type { EventFilter } from "@/api/client";
import { collectEvents } from "@/api/export";
import type { Event } from "@/api/types";
import { today } from "@/lib/time";
import { saveCsv } from "@/lib/download";
import { Empty, Problem, Loading } from "@/components/States";
import { RecordPeriod } from "./RecordPeriod";
import { eventCsvRows } from "./ledger";
import { NewRecord } from "./NewRecord";
import { LogResults } from "./LogResults";
import { RecordFilters } from "./RecordFilters";
import "./ledger.css";
import "./archive.css";
import { sites } from "@/lib/farm";

// An empty system ledger is not an empty history: the imported sheets are one
// step away and must not look like missing data.
function NoRecords({ refined, archive }: { refined: boolean; archive?: () => void }) {
  if (refined || !archive)
    return <Empty title="沒有相符的作業" detail="請試試其他日期或篩選條件。" />;
  return (
    <Empty title="系統內還沒有新登記" detail="過去的紙本與 Excel 紀錄保存在歷史原表。">
      <Button onClick={archive}>
        <Files size={16} />
        查看歷史原表
      </Button>
    </Empty>
  );
}

const Archive = lazy(() => import("./Archive"));
export function Records() {
  const [history, setHistory] = useWorkspaceState("sourceHistory", false);
  const { board, api, queries, user, site, notice } = useApp();
  const compact = useCompact();
  const showingArchive = !!user.archive && history;
  const [filter, setFilter] = useWorkspaceState<EventFilter>("log/" + site, { site });
  const [exporting, setExporting] = useState(false);
  const activeExport = useRef<AbortController | null>(null);
  useEffect(() => () => activeExport.current?.abort(), []);
  const [previewOpen, setPreviewOpen] = useWorkspaceState("logPreview", true);
  const batches = useMemo(
    () => new Map(board.batches.flatMap((batch) => (batch.id ? [[batch.id, batch] as const] : []))),
    [board.batches],
  );
  const deferred = useDeferredValue(filter);
  const query = useInfiniteQuery({ ...queries.events(deferred), enabled: !showingArchive });
  const rows = useMemo(() => query.data?.pages.flatMap((v) => v.items) ?? [], [query.data]);
  const changing = filter !== deferred;
  function update(changes: EventFilter, clear = false) {
    const next: EventFilter = { ...(clear ? {} : filter), ...changes, site };
    setFilter(
      Object.fromEntries(
        Object.entries(next).filter(([, v]) => v !== "" && v !== undefined && v !== false),
      ),
    );
  }
  async function exportCsv(chosen?: Event[]) {
    if (activeExport.current || changing || chosen?.length === 0) return;
    const controller = new AbortController();
    activeExport.current = controller;
    const session = api.signal();
    setExporting(true);
    try {
      const all = chosen ?? (await collectEvents(api, filter, controller.signal));
      if (session.aborted || controller.signal.aborted) return;
      const name = (user.demo ? "示範_" : "") + "場務紀錄_" + (chosen ? "所選_" : "") + today();
      saveCsv(name, eventCsvRows(all, batches));
      notice("已匯出 " + all.length + " 筆作業");
    } catch (e) {
      if (!session.aborted && !controller.signal.aborted)
        notice(e instanceof Error ? e.message : "匯出失敗", "error");
    } finally {
      activeExport.current = null;
      setExporting(false);
    }
  }
  return (
    <>
      <div className="page-head compact-heading ledger-heading">
        {user.archive ? (
          <section className="record-source">
            <PageTitle className={compact ? undefined : "sr-only"}>
              {showingArchive ? "歷史原表" : "作業紀錄"}
            </PageTitle>
            <Segments
              name="紀錄來源"
              indicator="capsule"
              value={showingArchive ? "archive" : "live"}
              choose={(source) => setHistory(source === "archive")}
              items={[
                {
                  value: "live",
                  label: (
                    <>
                      <ClipboardList size={16} aria-hidden />
                      作業紀錄
                    </>
                  ),
                },
                {
                  value: "archive",
                  label: (
                    <>
                      <Files size={16} aria-hidden />
                      歷史原表
                    </>
                  ),
                },
              ]}
            />
          </section>
        ) : (
          <div>
            <PageTitle>作業紀錄</PageTitle>
          </div>
        )}
        {showingArchive ? (
          <span className="archive-site">{sites[site]} · 唯讀</span>
        ) : (
          <>
            <RecordPeriod filter={filter} update={update} />
            <div className="actions">
              <BarSlot id="header-actions">
                <Button
                  className="condense"
                  aria-label="匯出篩選結果"
                  variant="ghost"
                  title="匯出篩選結果"
                  onClick={() => void exportCsv()}
                  disabled={!rows.length || changing}
                  loading={exporting}
                >
                  <Download size={16} />
                  <span>匯出</span>
                </Button>
              </BarSlot>

              <NewRecord filter={filter} />
            </div>
          </>
        )}
      </div>
      {showingArchive ? (
        <Suspense fallback={<Loading />}>
          <Archive key={site} />
        </Suspense>
      ) : (
        <section className="panel log-panel">
          <RecordFilters filter={filter} update={update} />
          {query.isPending ? (
            <Loading />
          ) : !rows.length && query.error ? (
            <Problem error={query.error} retry={() => void query.refetch()} />
          ) : rows.length === 0 ? (
            <NoRecords
              refined={Object.keys(filter).some((key) => key !== "site")}
              archive={user.archive ? () => setHistory(true) : undefined}
            />
          ) : null}
          {rows.length > 0 && (
            <LogResults
              key={JSON.stringify(deferred)}
              filter={deferred}
              query={query}
              rows={rows}
              batches={batches}
              previewOpen={previewOpen}
              setPreviewOpen={setPreviewOpen}
              changing={changing}
              exporting={exporting}
              download={(events) => void exportCsv(events)}
            />
          )}
        </section>
      )}
    </>
  );
}
