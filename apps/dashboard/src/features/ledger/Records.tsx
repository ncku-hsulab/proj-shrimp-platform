import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Button } from "@ui";
import { Download } from "lucide-react";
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

const Archive = lazy(() => import("./Archive"));
export function Records() {
  const { user, site } = useApp();
  const [history, setHistory] = useWorkspaceState("sourceHistory", !!user.archive);
  if (user.archive && history)
    return (
      <Suspense fallback={<Loading />}>
        <Archive key={site} close={() => setHistory(false)} />
      </Suspense>
    );
  return <LiveRecords archive={user.archive ? () => setHistory(true) : undefined} />;
}
function LiveRecords({ archive }: { archive?: () => void }) {
  const { board, api, queries, user, site, notice } = useApp();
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
  const query = useInfiniteQuery(queries.events(deferred));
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
        <div>
          <h1>作業紀錄</h1>
        </div>
        <RecordPeriod filter={filter} update={update} />
        <div className="actions">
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
          {archive && <Button onClick={archive}>歷史資料</Button>}
          <NewRecord filter={filter} />
        </div>
      </div>
      <section className="panel log-panel">
        <RecordFilters filter={filter} update={update} />
        {query.isPending ? (
          <Loading />
        ) : !rows.length && query.error ? (
          <Problem error={query.error} retry={() => void query.refetch()} />
        ) : rows.length === 0 ? (
          <Empty title="沒有相符的作業" detail="請試試其他日期或篩選條件。" />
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
    </>
  );
}
