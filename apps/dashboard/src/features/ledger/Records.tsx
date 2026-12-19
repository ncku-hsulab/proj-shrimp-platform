import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Button, Field } from "@ui";
import { PanelRightOpen, Download, Plus, RotateCcw, SlidersHorizontal } from "lucide-react";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import type { EventFilter } from "@/api/client";
import { collectEvents } from "@/api/export";
import type { Event } from "@/api/types";
import { getBatch, kinds, sites, writable } from "@/lib/farm";
import { today } from "@/lib/time";
import { saveCsv } from "@/lib/download";
import { Empty, Problem, Loading } from "@/components/States";
import { SearchBox } from "@/components/FarmControls";
import { eventCsvRows } from "./ledger";
import { LogResults } from "./LogResults";
import "./ledger.css";

export function Records() {
  const { board, api, queries, selected, edit, user, site, notice } = useApp();
  const [filter, setFilter] = useWorkspaceState<EventFilter>("log", {});
  const [expanded, setExpanded] = useWorkspaceState("logFiltersVisible", false);
  const filters = [filter.site, filter.pond, filter.kind, filter.from, filter.to].filter(Boolean);
  const [exporting, setExporting] = useState(false);
  const activeExport = useRef<AbortController | null>(null);
  useEffect(() => () => activeExport.current?.abort(), []);
  const target = filter.pond
    ? board.ponds.find((p) => p.code === filter.pond && (!filter.site || p.site === filter.site))
    : filter.site && filter.site !== site
      ? board.ponds.find((p) => p.site === filter.site)
      : selected;
  const canEnter =
    target && writable(user, target.site) && (!filter.cycle || filter.cycle === target.cycleId);
  const [, setOffset] = useWorkspaceState("logScroll", 0);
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
    const next: EventFilter = clear ? {} : { ...filter, ...changes };
    setFilter(
      Object.fromEntries(
        Object.entries(next).filter(([, v]) => v !== "" && v !== undefined && v !== false),
      ),
    );
    setOffset(0);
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
        notice(e instanceof Error ? e.message : "匯出失敗");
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
          <p>按發生時間排序，可查來源與更正紀錄。</p>
        </div>
        <div className="actions">
          <Button
            className="condense"
            title="匯出篩選結果"
            onClick={() => void exportCsv()}
            disabled={!rows.length || changing}
            loading={exporting}
          >
            <Download size={16} />
            <span>匯出篩選結果</span>
          </Button>
          {canEnter && (
            <Button variant="primary" onClick={() => edit({ pond: target })}>
              <Plus size={17} />
              新增紀錄
            </Button>
          )}
        </div>
      </div>
      <section className="panel log-panel">
        <div className="toolbar inset">
          <div className="grow">
            <SearchBox
              placeholder="池號、家系、批次或內容"
              value={filter.search ?? ""}
              onChange={(v) => update({ search: v })}
            />
          </div>
          <Button
            className="filter-toggle"
            aria-expanded={expanded}
            aria-controls="record-filters"
            onClick={() => setExpanded(!expanded)}
          >
            <SlidersHorizontal size={16} />
            篩選{filters.length ? " " + filters.length : ""}
          </Button>
          <div id="record-filters" className="filter-fields" data-expanded={expanded}>
            <Field label="場別">
              <select
                value={filter.site ?? ""}
                onChange={(e) =>
                  update({
                    site: (e.target.value || undefined) as EventFilter["site"],
                    pond: undefined,
                    cycle: undefined,
                  })
                }
              >
                <option value="">兩場</option>
                {Object.entries(sites).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="池缸">
              <select
                value={filter.pond ?? ""}
                onChange={(e) => update({ pond: e.target.value, cycle: undefined })}
              >
                <option value="">全部池位</option>
                {board.ponds
                  .filter((p) => !filter.site || p.site === filter.site)
                  .map((p) => (
                    <option key={p.code}>{p.code}</option>
                  ))}
              </select>
            </Field>
            <Field label="類別">
              <select value={filter.kind ?? ""} onChange={(e) => update({ kind: e.target.value })}>
                <option value="">全部作業</option>
                {Object.entries(kinds).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="起日">
              <input
                type="date"
                max={filter.to || today()}
                value={filter.from ?? ""}
                onChange={(e) => update({ from: e.target.value })}
              />
            </Field>
            <Field label="迄日">
              <input
                type="date"
                min={filter.from}
                max={today()}
                value={filter.to ?? ""}
                onChange={(e) => update({ to: e.target.value })}
              />
            </Field>
          </div>
        </div>
        {!expanded && filters.length > 0 && (
          <p className="filter-selection fine">
            {[
              filter.site && sites[filter.site],
              filter.pond,
              filter.kind && kinds[filter.kind as keyof typeof kinds],
              filter.from && filter.from + " 起",
              filter.to && filter.to + " 止",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        <div className="log-meta split wrap">
          <div className="row wrap">
            <label className="choice">
              <input
                type="checkbox"
                checked={filter.audit ?? false}
                onChange={(e) => update({ audit: e.target.checked })}
              />
              含更正前版本
            </label>
            {filter.batch && (
              <span className="chip">{getBatch(board, filter.batch)?.name} · 指定批次</span>
            )}
            {filter.cycle && <span className="chip">指定池期</span>}
            {Object.keys(filter).length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => update({}, true)}>
                <RotateCcw size={14} />
                重設
              </Button>
            )}
          </div>
          <div className="row">
            <output className="fine">
              {query.isFetching || changing ? "更新中…" : "已載入 " + rows.length + " 筆"}
            </output>
            {!previewOpen && rows.length > 0 && (
              <button
                type="button"
                className="log-show-preview"
                onClick={() => setPreviewOpen(true)}
              >
                <PanelRightOpen size={15} /> 開啟預覽
              </button>
            )}
          </div>
        </div>
        {query.isPending ? (
          <Loading />
        ) : !rows.length && query.error ? (
          <Problem error={query.error} retry={() => void query.refetch()} />
        ) : rows.length === 0 ? (
          <Empty title="沒有相符的作業" detail="可調整日期、場別或清除篩選。" />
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
