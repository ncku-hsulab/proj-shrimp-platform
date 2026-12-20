import { origin } from "./ledger";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { UseInfiniteQueryResult } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Pin, PinOff } from "lucide-react";
import { Button } from "@ui";
import type { EventFilter } from "@/api/client";
import type { Batch, Event } from "@/api/types";
import { useCompact } from "@/hooks/useCompact";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { kinds, sites } from "@/lib/farm";
import { formatTime } from "@/lib/time";
import { EntryIcon, Hit } from "./EntryText";
import { EntryPreview } from "./EntryPreview";
import { SelectionBar } from "./SelectionBar";
import { changeSelection, matchContext, selectedEvents } from "./ledger";

type ResultProps = {
  rows: Event[];
  batches: ReadonlyMap<string, Batch>;
  filter: EventFilter;
  query: Pick<
    UseInfiniteQueryResult,
    "hasNextPage" | "isFetchingNextPage" | "fetchNextPage" | "isFetchNextPageError"
  >;
  previewOpen: boolean;
  setPreviewOpen: (open: boolean) => void;
  changing: boolean;
  exporting: boolean;
  download: (events: Event[]) => void;
};

type LedgerState = { filter: EventFilter; ids: ReadonlySet<string>; pinned?: string };
const empty: ReadonlySet<string> = new Set();

export function LogResults({
  rows,
  batches,
  filter,
  query,
  previewOpen,
  setPreviewOpen,
  changing,
  exporting,
  download,
}: ResultProps) {
  const { inspect, site } = useApp();
  const [offset, setOffset] = useWorkspaceState("logScroll/" + site, 0);
  const [state, setState] = useWorkspaceState<LedgerState>("logSelection/" + site, {
    filter,
    ids: empty,
  });
  const [focused, setFocused] = useState<string>();
  const compact = useCompact();
  const [editing, edit] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const events = useMemo(() => new Map(rows.map((e) => [e.id, e])), [rows]);
  // The filter object is owned by the signed-in workspace. Returning to this
  // same query restores its selection, while a new search always starts clean.
  const current = state.filter === filter && !changing ? state : undefined;
  const ids = current?.ids ?? empty;
  const selecting = compact && (editing || ids.size > 0);
  const selected = useMemo(() => selectedEvents(rows, ids), [rows, ids]);
  const pinned = current?.pinned && previewOpen ? events.get(current.pinned) : undefined;
  const choose = useCallback(
    (id: string, checked: boolean) => {
      setState((prev) => {
        const active = prev.filter === filter ? prev : { filter, ids: empty };
        return { ...active, ids: changeSelection(active.ids, id, checked) };
      });
    },
    [filter, setState],
  );
  const selectLoaded = (check: boolean) =>
    setState({ filter, pinned: pinned?.id, ids: check ? new Set(events.keys()) : empty });
  const pin = useCallback(
    (id: string) => {
      setFocused(id);
      setState((prev) => {
        const active = prev.filter === filter ? prev : { filter, ids: empty };
        return { ...active, pinned: active.pinned === id ? undefined : id };
      });
      setPreviewOpen(true);
    },
    [filter, setPreviewOpen, setState],
  );
  const close = () => {
    setState({ filter, ids });
    setPreviewOpen(false);
  };

  // Virtualizer reads its live layout on each render, never compiler-memoize this instance.
  // oxlint-disable-next-line react/incompatible-library
  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => 62,
    overscan: 8,
    initialOffset: offset,
    getItemKey: (i) => rows[i].id,
  });
  const positions = virtual.getVirtualItems();
  const last = positions.at(-1)?.index ?? 0;
  const { hasNextPage, isFetchingNextPage, fetchNextPage, isFetchNextPageError } = query;
  useEffect(() => {
    if (
      !changing &&
      last >= rows.length - 8 &&
      hasNextPage &&
      !isFetchingNextPage &&
      !isFetchNextPageError
    )
      void fetchNextPage();
  }, [
    changing,
    fetchNextPage,
    hasNextPage,
    isFetchNextPageError,
    isFetchingNextPage,
    last,
    rows.length,
  ]);

  const firstVisible = positions.find((r) => r.end > offset)?.index ?? 0;
  const preview = pinned ?? (focused ? events.get(focused) : undefined) ?? rows[firstVisible];
  const search = filter.search?.trim() ?? "";
  const all = selected.length > 0 && selected.length === events.size;
  return (
    <div className="log-results" data-preview={previewOpen} aria-busy={changing}>
      <div
        className="log-list"
        data-selected={selected.length > 0}
        data-selecting={selecting || undefined}
      >
        <div className="log-header">
          <label className="log-check" title={"選取已載入的 " + rows.length + " 筆"}>
            <input
              type="checkbox"
              aria-label={"選取已載入的 " + rows.length + " 筆"}
              disabled={changing}
              ref={(element) => {
                if (element) element.indeterminate = !all && selected.length > 0;
              }}
              checked={all}
              onChange={(e) => selectLoaded(e.target.checked)}
            />
          </label>
          <div className="log-cols" aria-hidden="true">
            <span>類別</span>
            <span>場別與池號</span>
            <span>作業內容</span>
            <span className="log-actor">登記人</span>
            <span>發生時間 ↓</span>
          </div>
          {compact && (
            <button
              className="log-select-toggle"
              type="button"
              disabled={changing || exporting}
              onClick={() => {
                if (selecting) selectLoaded(false);
                edit(!selecting);
              }}
            >
              {selecting ? "取消" : "選取"}
            </button>
          )}
        </div>
        <div
          className="log-window"
          ref={scroll}
          onScroll={(e) => setOffset(e.currentTarget.scrollTop)}
          data-scroll-restoration-id="log-window"
        >
          <div style={{ height: virtual.getTotalSize(), position: "relative" }}>
            {positions.map((position) => {
              const event = rows[position.index];
              return (
                <LogEntry
                  key={position.key}
                  event={event}
                  start={position.start}
                  size={position.size}
                  batch={event.batchId ? batches.get(event.batchId) : undefined}
                  search={search}
                  checked={ids.has(event.id)}
                  disabled={changing}
                  selecting={selecting}
                  active={previewOpen && preview?.id === event.id}
                  pinned={pinned?.id === event.id}
                  choose={choose}
                  focus={setFocused}
                  pin={pin}
                  inspect={inspect}
                />
              );
            })}
          </div>
          {hasNextPage && (
            <Button
              variant="ghost"
              loading={isFetchingNextPage}
              disabled={changing}
              onClick={() => void fetchNextPage()}
            >
              {isFetchNextPageError ? "重試" : "載入更多紀錄"}
            </Button>
          )}
        </div>
        <SelectionBar
          count={selected.length}
          busy={exporting || changing}
          clear={() => {
            selectLoaded(false);
            edit(false);
          }}
          download={() => download(selected)}
        />
      </div>
      {previewOpen && preview && (
        <EntryPreview
          event={preview}
          batch={preview.batchId ? batches.get(preview.batchId) : undefined}
          search={search}
          pinned={!!pinned}
          toggle={() => pin(preview.id)}
          close={close}
          open={() => inspect(preview)}
        />
      )}
    </div>
  );
}

type EntryProps = {
  event: Event;
  batch?: Batch;
  start: number;
  size: number;
  search: string;
  checked: boolean;
  selecting: boolean;
  disabled: boolean;
  active: boolean;
  pinned: boolean;
  focus: (id: string) => void;
  pin: (id: string) => void;
  choose: (id: string, checked: boolean) => void;
  inspect: (event: Event) => void;
};

const LogEntry = memo(function LogEntry({
  event: e,
  batch,
  start,
  size,
  search,
  checked,
  selecting,
  active,
  pinned,
  disabled,
  choose,
  focus,
  pin,
  inspect,
}: EntryProps) {
  const context = matchContext(e, batch, search);
  const title =
    (e.pond || "交接單") + " " + kinds[e.kind] + " " + e.at.slice(0, 19).replace("T", " ");
  return (
    <div
      className="log-item"
      data-event-id={e.id}
      data-checked={checked}
      data-active={active}
      data-pinned={pinned}
      style={{ height: size, transform: "translateY(" + start + "px)" }}
      onPointerEnter={(ev) => {
        if (ev.pointerType !== "touch") focus(e.id);
      }}
      onFocus={() => focus(e.id)}
    >
      <label className="log-check">
        <input
          type="checkbox"
          checked={checked}
          aria-label={"選取 " + title}
          disabled={disabled}
          onChange={(ev) => choose(e.id, ev.target.checked)}
        />
      </label>
      <button
        className={"log-cols log-row" + (e.replacedBy ? " corrected" : "")}
        type="button"
        disabled={disabled}
        aria-pressed={selecting ? checked : undefined}
        onClick={() => (selecting ? choose(e.id, !checked) : inspect(e))}
      >
        <span className="log-kind">
          <EntryIcon kind={e.kind} />
          {kinds[e.kind]}
        </span>
        <span className="log-pond">
          <strong>
            <Hit text={e.pond || "交接單"} search={search} />
          </strong>
          <small>{sites[e.site]}</small>
        </span>
        <span className="log-summary">
          <span>
            {e.replacedBy ? "已更正 · " : e.supersedes ? "修訂 · " : ""}
            <Hit text={e.summary} search={search} />
          </span>
          {context && (
            <small>
              <Hit text={context} search={search} />
            </small>
          )}
        </span>
        <span className="log-actor">
          <Hit text={e.actor} search={search} />
          <small>{origin(e)}</small>
        </span>
        <time dateTime={e.at}>
          {formatTime(e.at)}
          <small>{e.at.slice(0, 4)}</small>
        </time>
      </button>
      <button
        type="button"
        className="log-pin"
        disabled={disabled}
        aria-label={(pinned ? "取消釘選 " : "釘選 ") + title}
        title={pinned ? "取消釘選" : "釘選這筆預覽"}
        onClick={() => pin(e.id)}
      >
        {pinned ? <PinOff size={15} /> : <Pin size={15} />}
      </button>
    </div>
  );
});
