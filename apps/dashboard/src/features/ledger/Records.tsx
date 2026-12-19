import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Button, Field } from "@ui";
import { ChevronRight, Download, Plus, RotateCcw, SlidersHorizontal } from "lucide-react";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import type { EventFilter } from "@/api/client";
import { collectEvents } from "@/api/export";
import type { Event } from "@/api/types";
import { getBatch, kinds, sites, writable } from "@/lib/farm";
import { formatTime, today } from "@/lib/time";
import { saveCsv } from "@/lib/download";
import { Empty, Problem, Loading } from "@/components/States";
import { SearchBox } from "@/components/FarmControls";
import { details } from "./details";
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
  const [offset, setOffset] = useWorkspaceState("logScroll", 0);
  const scroll = useRef<HTMLDivElement>(null);
  const deferred = useDeferredValue(filter);
  const query = useInfiniteQuery(queries.events(deferred));
  const rows = useMemo(() => query.data?.pages.flatMap((v) => v.items) ?? [], [query.data]);
  // Virtualizer reads its live layout on each render, never compiler-memoize this instance.
  // oxlint-disable-next-line react/incompatible-library
  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => 68,
    overscan: 8,
    initialOffset: offset,
    getItemKey: (i) => rows[i].id,
  });
  const virtualRows = virtual.getVirtualItems();
  const last = virtualRows.at(-1)?.index ?? 0;
  const { hasNextPage, isFetchingNextPage, fetchNextPage, isFetchNextPageError } = query;
  useEffect(() => {
    if (last >= rows.length - 8 && hasNextPage && !isFetchingNextPage && !isFetchNextPageError)
      void fetchNextPage();
  }, [fetchNextPage, hasNextPage, isFetchNextPageError, isFetchingNextPage, last, rows.length]);
  function update(changes: EventFilter, clear = false) {
    const next: EventFilter = clear ? {} : { ...filter, ...changes };
    setFilter(
      Object.fromEntries(
        Object.entries(next).filter(([, v]) => v !== "" && v !== undefined && v !== false),
      ),
    );
    setOffset(0);
    if (scroll.current) scroll.current.scrollTop = 0;
  }
  async function exportCsv() {
    if (activeExport.current) return;
    const controller = new AbortController();
    activeExport.current = controller;
    const session = api.signal();
    setExporting(true);
    try {
      const all = await collectEvents(api, filter, controller.signal);
      if (session.aborted || controller.signal.aborted) return;
      saveCsv((user.demo ? "示範_" : "") + "場務紀錄_" + today(), [
        [
          "發生時間",
          "場別",
          "池號",
          "類別",
          "批次",
          "內容",
          "來源",
          "操作人",
          "登記時間",
          "作業ID",
          "池期ID",
          "原筆",
          "取代者",
        ],
        ...all.map((e) => [
          e.at,
          sites[e.site],
          e.pond,
          kinds[e.kind],
          getBatch(board, e.batchId)?.name,
          details(e)
            .map((x) => x.join(" "))
            .join("、"),
          e.source,
          e.actor,
          e.recorded,
          e.id,
          e.cycleId,
          e.supersedes,
          e.replacedBy,
        ]),
      ]);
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
      <div className="page-head compact-heading">
        <div>
          <h1>作業紀錄</h1>
          <p>按發生時間排序，可查來源與更正紀錄。</p>
        </div>
        <div className="actions">
          <Button
            className="condense"
            title="匯出篩選結果"
            onClick={exportCsv}
            disabled={!rows.length}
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
          <output className="fine">
            {query.isFetching ? "更新中…" : "已載入 " + rows.length + " 筆"}
          </output>
        </div>
        <div className="log-header log-cols" aria-hidden="true">
          <span>發生時間 ↓</span>
          <span>場別與池號</span>
          <span>類別</span>
          <span>作業內容</span>
          <span>登記人</span>
          <span />
        </div>
        {query.isPending ? (
          <Loading />
        ) : !rows.length && query.error ? (
          <Problem error={query.error} retry={() => void query.refetch()} />
        ) : rows.length === 0 ? (
          <Empty title="沒有相符的作業" detail="可調整日期、場別或清除篩選。" />
        ) : null}
        <div
          className="log-window"
          ref={scroll}
          onScroll={(e) => setOffset(e.currentTarget.scrollTop)}
          data-scroll-restoration-id="log-window"
        >
          <div style={{ height: virtual.getTotalSize(), position: "relative" }}>
            {virtualRows.map((row) => (
              <LogRow key={row.key} event={rows[row.index]} start={row.start} />
            ))}
          </div>
          {hasNextPage && (
            <Button
              variant="ghost"
              loading={isFetchingNextPage}
              onClick={() => void fetchNextPage()}
            >
              {isFetchNextPageError ? "重試" : "載入更多紀錄"}
            </Button>
          )}
        </div>
      </section>
    </>
  );
}

function LogRow({ event: e, start }: { event: Event; start: number }) {
  const { inspect } = useApp();
  return (
    <button
      className={"log-cols log-row" + (e.replacedBy ? " corrected" : "")}
      style={{ transform: `translateY(${start}px)` }}
      onClick={() => inspect(e)}
      type="button"
    >
      <time dateTime={e.at}>
        {formatTime(e.at)}
        <small>{e.at.slice(0, 4)}</small>
      </time>
      <span>
        <strong>{e.pond || "交接單"}</strong>
        <small>{sites[e.site]}</small>
      </span>
      <span>
        <span
          className={
            "chip " +
            (e.replacedBy
              ? ""
              : e.kind === "water"
                ? "good"
                : e.kind === "feed"
                  ? "holding"
                  : e.kind === "move"
                    ? "todo"
                    : "")
          }
        >
          {kinds[e.kind]}
        </span>
      </span>
      <span className="log-summary">
        {e.replacedBy ? "已更正 · " : e.supersedes ? "修訂 · " : ""}
        {e.summary}
        <small>{e.note}</small>
      </span>
      <span>
        {e.actor}
        <small>{e.source === "sensor" ? "感測器" : "人工登記"}</small>
      </span>
      <ChevronRight size={16} className="muted" />
    </button>
  );
}
