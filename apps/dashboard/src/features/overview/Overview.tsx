import { statusLabel } from "@/features/overview/inventory";
import {
  useLayoutEffect,
  useRef,
  useCallback,
  useDeferredValue,
  useMemo,
  useEffect,
  useState,
} from "react";
import { LayoutGrid, List, Box, SlidersHorizontal } from "lucide-react";
import { changeView } from "@/app/routing/changeView";
import { HeaderActions, PageTitle } from "@/app/HeaderActions";
import { FindTrigger, Lookup } from "./Lookup";
import { useCompact } from "@/hooks/useCompact";
import { Button, Dialog } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { matchesPond, sites } from "@/lib/farm";
import { formatTime } from "@/lib/time";
import { SearchBox, Segments } from "@/components/FarmControls";
import { PondPeek } from "./PondPeek";
import { useReplay } from "./History";

import { MapFrame } from "./MapFrame";
import { PondList } from "./PondList";
import { FieldInspector, useFieldInspector } from "./FieldInspector";
import { PondSheet } from "./PondPanel";
import type { Pond } from "@/api/types";

import "./overview.css";

const views = [
  {
    value: "map",
    label: (
      <>
        <Box size={16} />
        立體
      </>
    ),
  },
  {
    value: "flat",
    label: (
      <>
        <LayoutGrid size={15} /> 平面
      </>
    ),
  },
  {
    value: "list",
    label: (
      <>
        <List size={16} />
        清單
      </>
    ),
  },
] as const;

type PondFilter = Pond["status"] | "attention" | "pending";
function matchesStatus(p: Pond, status: PondFilter) {
  if (status === "attention") return p.attention;
  return (p.pendingInventory ? "pending" : p.status) === status;
}

export function Overview({ initialReplay = false }: { initialReplay?: boolean }) {
  const replay = useReplay(initialReplay);
  const reviewing = replay.active;
  const { board, site, selected, select } = useApp();
  const { pinned, pin, closeButton, openButton } = useFieldInspector();
  const [liveView, setView] = useWorkspaceState<"map" | "flat" | "list">("overviewView", "map");
  const view = reviewing && liveView === "list" ? "map" : liveView;
  const [, setFieldList] = useWorkspaceState("fieldListVisible", false);
  useLayoutEffect(() => {
    setFieldList(view === "list");
  }, [view, setFieldList]);
  const [filter, setFilter] = useWorkspaceState("overviewQuery-" + site, "");
  const [status, setStatus] = useWorkspaceState<PondFilter | "">("overviewStatus-" + site, "");
  const [request, locate] = useState(0);
  const [find, setFind] = useWorkspaceState("pondLookup", false);
  const compact = useCompact();
  const [filters, showFilters] = useState(false);
  const [fromLabel, consume] = useWorkspaceState("phoneDetail", false);
  const summary = useRef<HTMLDivElement>(null);
  const [phoneDetail, setPhoneDetail] = useState(fromLabel);
  useEffect(() => {
    if (fromLabel) consume(false);
  }, [fromLabel, consume]);
  const ponds = useMemo(() => board.ponds.filter((p) => p.site === site), [board, site]);
  const matchingCodes = useMemo(
    () =>
      status
        ? new Set(ponds.filter((p) => matchesStatus(p, status)).map((p) => p.code))
        : undefined,
    [ponds, status],
  );
  function filterBy(next: typeof status) {
    setStatus(next);
    setFilter("");
    showFilters(false);
    if (!next || view === "list") return;
    const matches = ponds.filter((p) => matchesStatus(p, next));
    const first = matches.find((p) => p.code === selected.code) ?? matches[0];
    if (first) {
      select(site, first.code);
      locate((n) => n + 1);
    }
  }
  const pick = useCallback(
    (code: string) => {
      if (matchingCodes && !matchingCodes.has(code)) setStatus("");
      select(site, code);
      pin(true);
      if (compact && (view === "list" || code === selected.code)) setPhoneDetail(true);
    },
    [select, site, compact, view, selected.code, pin, matchingCodes, setStatus],
  );
  const search = useDeferredValue(filter);
  const list = useMemo(
    () =>
      ponds.filter(
        (p) => (!status || matchesStatus(p, status)) && matchesPond(p, search, board.batches),
      ),
    [board.batches, ponds, status, search],
  );
  function found(p?: Pond) {
    if (!p) return;
    if (p.site === site && matchingCodes && !matchingCodes.has(p.code)) setStatus("");
    select(p.site, p.code);

    pin(true);
    if (view === "list") setView("map");
    locate((value) => value + 1);
    setFind(false);
  }
  const counts = (["active", "holding", "empty", "pending", "disabled", "attention"] as const)
    .map((k) => ({
      key: k,
      name: k === "attention" ? "待追蹤" : k === "pending" ? "盤點待核" : statusLabel(false, k),
      n: ponds.filter((p) => matchesStatus(p, k)).length,
    }))
    .filter(({ key, n }) => key !== "pending" || n > 0 || status === key);
  const lookup = <FindTrigger compact={compact} onClick={() => setFind(true)} />;
  const attention = counts.find((s) => s.key === "attention")?.n ?? 0;
  const filterLabel = counts.find((s) => s.key === status)?.name;
  const legend = (
    <div className="legend">
      {counts.map(({ key, name, n }) => (
        <button
          key={key}
          type="button"
          aria-pressed={status === key}
          disabled={!n && status !== key}
          onClick={() => filterBy(status === key ? "" : key)}
        >
          <i className={key} />
          {name}
          <strong>{n}</strong>
        </button>
      ))}
    </div>
  );
  const filterButton = (
    <button
      type="button"
      className="brief-scope"
      aria-haspopup="dialog"
      title="依池況篩選"
      onClick={() => showFilters(true)}
    >
      <SlidersHorizontal size={compact ? 18 : 16} />
      {view === "list" ? (
        <span>
          {filterLabel ?? "全場"} {list.length} 池
        </span>
      ) : matchingCodes ? (
        <span className="brief-selected">
          {filterLabel} {matchingCodes.size}
        </span>
      ) : attention ? (
        <span className="brief-attention">{attention} 待追蹤</span>
      ) : (
        !compact && <span>池況篩選</span>
      )}
      <span className="sr-only">依池況篩選</span>
    </button>
  );
  const viewSwitch = (
    <Segments
      indicator="capsule"
      group={compact ? "plan-modes" : undefined}
      name={reviewing ? "回看檢視" : "場域檢視"}
      value={view}
      items={reviewing ? views.slice(0, 2) : views}
      choose={(next) => {
        if (next === view) return;
        if (next === "list" || view === "list") changeView("map-change", () => setView(next));
        else setView(next);
      }}
    />
  );
  return (
    <>
      <div
        className={reviewing ? "field-workspace replay" : "field-workspace"}
        data-inspector={pinned || undefined}
      >
        {compact && view !== "list" && (
          <HeaderActions>
            {reviewing ? (
              replay.live
            ) : (
              <>
                {filterButton}
                {lookup}
              </>
            )}
          </HeaderActions>
        )}
        {!compact && (
          <FieldInspector
            history={reviewing ? replay.info : undefined}
            count={ponds.length}
            pinned={pinned}
          >
            {closeButton}
          </FieldInspector>
        )}
        <section
          className={"field-canvas" + (view === "list" ? " list-mode" : "")}
          aria-busy={reviewing && replay.busy}
          aria-label="場域工作區"
        >
          {compact && <PageTitle>場域總覽</PageTitle>}
          {!compact ? (
            <div className="field-head">
              {openButton}
              <h1 className="sr-only">場域總覽</h1>
              {reviewing && replay.clock}
              {viewSwitch}
              {reviewing ? replay.live : filterButton}
            </div>
          ) : (
            view === "list" && (
              <div className="field-brief">
                {filterButton}
                {viewSwitch}
              </div>
            )
          )}
          {compact && reviewing && replay.clock}
          {view !== "list" ? (
            <MapFrame
              history={reviewing}
              matchingCodes={reviewing ? undefined : matchingCodes}
              request={request}
              key={site}
              relief={view === "map"}
              ponds={reviewing ? replay.ponds : ponds}
              pick={reviewing ? replay.choose : pick}
            >
              {compact && viewSwitch}
            </MapFrame>
          ) : (
            <div className="atlas-list">
              <PondList ponds={list} pick={pick}>
                {(first) => (
                  <div className="table-search">
                    <SearchBox
                      placeholder="搜尋此場池號、區域或批次"
                      value={filter}
                      onChange={setFilter}
                      onEnter={() => {
                        if (first && filter === search) pick(first);
                      }}
                    />
                    {(status || filter) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setFilter("");
                          setStatus("");
                        }}
                      >
                        清除篩選
                      </Button>
                    )}
                    {!compact && legend}
                  </div>
                )}
              </PondList>
            </div>
          )}
          {view !== "list" && replay.ruler}
        </section>
        {replay.overlay}
        {compact && !reviewing && view !== "list" && (
          <PondPeek source={summary} expand={() => setPhoneDetail(true)} />
        )}
      </div>
      <Dialog
        open={filters}
        onOpenChange={showFilters}
        title="依池況篩選"
        description={sites[site] + " · " + formatTime(board.now) + " 更新"}
      >
        <div className="status-options">
          <button type="button" aria-pressed={!status} onClick={() => filterBy("")}>
            全部池位<strong>{ponds.length}</strong>
          </button>
          {legend}
        </div>
      </Dialog>
      <PondSheet source={summary} open={phoneDetail} onOpenChange={setPhoneDetail} />
      <Lookup open={find} close={() => setFind(false)} choose={found} />
    </>
  );
}
