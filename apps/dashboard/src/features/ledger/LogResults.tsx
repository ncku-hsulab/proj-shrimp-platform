import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { UseInfiniteQueryResult } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { PanelRightOpen, ListChecks } from "lucide-react";
import { Button, SpringCheck, ScrollEdge, ScrollStart } from "@ui";
import type { EventFilter } from "@/api/client";
import type { Batch, Event } from "@/api/types";
import { localInput } from "@/lib/time";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { LogEntry } from "./LogEntry";
import { EntryPreview } from "./EntryPreview";
import { SelectionBar } from "./SelectionBar";
import { changeSelection, selectedEvents } from "./ledger";

type ResultProps = {
  rows: Event[];
  batches: ReadonlyMap<string, Batch>;
  filter: EventFilter;
  query: Pick<
    UseInfiniteQueryResult,
    "hasNextPage" | "isFetching" | "isFetchingNextPage" | "fetchNextPage" | "isFetchNextPageError"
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
  // A deferred query may still dispatch a scroll event after a filter change.
  // Only its own virtual list can restore that position, never the next query.
  const [position, remember] = useWorkspaceState<{ filter: EventFilter; top: number }>(
    "logScroll/" + site,
    { filter, top: 0 },
  );
  const offset = position.filter === filter ? position.top : 0;
  const viewportId = useId();
  const selectAllId = useId();
  const [state, setState] = useWorkspaceState<LedgerState>("logSelection/" + site, {
    filter,
    ids: empty,
  });
  const [focused, setFocused] = useState<string>();
  const [editing, edit] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const events = useMemo(() => new Map(rows.map((e) => [e.id, e])), [rows]);
  // The filter object is owned by the signed-in workspace. Returning to this
  // same query restores its selection, while a new search always starts clean.
  const current = state.filter === filter && !changing ? state : undefined;
  const ids = current?.ids ?? empty;
  const selecting = editing || ids.size > 0;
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
    estimateSize: () => 68,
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

  // A sliver under the top fade should not drive the date or default preview.
  const firstVisible =
    positions.find((r) => r.start + r.size / 2 >= offset)?.index ?? positions.at(-1)?.index ?? 0;
  const day = localInput(new Date(rows[firstVisible].at)).slice(0, 10).replaceAll("-", "/");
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
        <div className="log-header log-meta">
          <label
            className="log-check"
            inert={!selecting}
            htmlFor={selectAllId}
            title={"選取已載入的 " + rows.length + " 筆"}
          >
            <SpringCheck
              id={selectAllId}
              aria-label={"選取已載入的 " + rows.length + " 筆"}
              disabled={changing}
              ref={(element) => {
                if (element) element.indeterminate = !all && selected.length > 0;
              }}
              checked={all}
              onChange={(e) => selectLoaded(e.target.checked)}
            />
          </label>
          <output>
            {selecting ? "全選" : day} ·{" "}
            {query.isFetching || changing ? "更新中…" : "已載入 " + rows.length + " 筆"}
          </output>
          <div className="row">
            {!previewOpen && !selecting && (
              <button
                type="button"
                className="log-show-preview"
                onClick={() => setPreviewOpen(true)}
              >
                <PanelRightOpen size={15} /> 開啟預覽
              </button>
            )}
            <button
              className="log-select-toggle"
              type="button"
              disabled={changing || exporting}
              onClick={() => {
                if (selecting) selectLoaded(false);
                edit(!selecting);
              }}
            >
              {!selecting && <ListChecks size={16} />}
              {selecting ? "取消" : "選取"}
            </button>
          </div>
        </div>
        <div
          className="log-window"
          ref={scroll}
          onScroll={(e) => {
            if (!changing && e.currentTarget.scrollTop !== offset)
              remember({ filter, top: e.currentTarget.scrollTop });
          }}
          data-scroll-restoration-id={viewportId}
        >
          <ScrollStart />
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
          <ScrollEdge />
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
      {preview && (
        <EntryPreview
          visible={previewOpen}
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
