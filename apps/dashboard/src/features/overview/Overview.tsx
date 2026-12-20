import { useRef, useCallback, useDeferredValue, useMemo, useEffect, useState } from "react";
import {
  LayoutGrid,
  List,
  PanelLeftClose,
  PanelLeftOpen,
  Box,
  SlidersHorizontal,
} from "lucide-react";
import { changeView } from "@/app/routing/changeView";
import { HandheldTitle } from "@/app/HandheldTitle";
import { FindTrigger, Lookup } from "./Lookup";
import { useCompact } from "@/hooks/useCompact";
import { Button, Dialog } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { matchesPond, sites, statusNames } from "@/lib/farm";
import { shortDate, formatTime } from "@/lib/time";
import { SearchBox, Segments } from "@/components/FarmControls";
import { PondPeek } from "./PondPeek";
import { Ruler } from "./Ruler";
import { MapFrame } from "./MapFrame";
import { PondList } from "./PondList";
import { PondPanel, PondSheet } from "./PondPanel";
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

export function Overview() {
  const { board, site, selected, select } = useApp();
  const [pinned, pin] = useWorkspaceState("pinPond", true);
  const [view, setView] = useWorkspaceState<"map" | "flat" | "list">("overviewView", "map");
  const [filter, setFilter] = useWorkspaceState("overviewQuery-" + site, "");
  const [status, setStatus] = useWorkspaceState<Pond["status"] | "attention" | "">(
    "overviewStatus-" + site,
    "",
  );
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
        ? new Set(
            ponds
              .filter((p) => (status === "attention" ? p.attention : p.status === status))
              .map((p) => p.code),
          )
        : undefined,
    [ponds, status],
  );
  function filterBy(next: typeof status) {
    setStatus(next);
    setFilter("");
    showFilters(false);
    if (!next || view === "list") return;
    const matches = ponds.filter((p) => (next === "attention" ? p.attention : p.status === next));
    const first = matches.find((p) => p.code === selected.code) ?? matches[0];
    if (first) {
      select(site, first.code);
      locate((n) => n + 1);
    }
  }
  const pick = useCallback(
    (code: string) => {
      if (matchingCodes && !matchingCodes.has(code)) setStatus("");
      if (!compact && !pinned) {
        changeView("pond-resize", () => {
          select(site, code);
          pin(true);
        });
        return;
      }
      select(site, code);
      pin(true);
      if (compact && (view === "list" || code === selected.code)) setPhoneDetail(true);
    },
    [select, site, compact, view, selected.code, pin, pinned, matchingCodes, setStatus],
  );
  const search = useDeferredValue(filter);
  const list = useMemo(
    () =>
      ponds.filter(
        (p) =>
          (!status || (status === "attention" ? p.attention : p.status === status)) &&
          matchesPond(p, search, board.batches),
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
  const counts = (["active", "holding", "empty", "disabled", "attention"] as const).map((k) => ({
    key: k,
    name: k === "attention" ? "待追蹤" : statusNames[k],
    n: ponds.filter((p) => (k === "attention" ? p.attention : p.status === k)).length,
  }));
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
      floating={view !== "list"}
      group="plan-modes"
      name="場域檢視"
      value={view}
      items={views}
      choose={(next) => {
        if (next !== view) changeView("map-change", () => setView(next));
      }}
    />
  );
  return (
    <>
      <div className="field-workspace" data-inspector={pinned || undefined}>
        {compact && (
          <HandheldTitle>
            {view !== "list" && (
              <>
                {filterButton}
                {lookup}
              </>
            )}
          </HandheldTitle>
        )}
        {!compact && pinned && (
          <div className="field-detail" data-scroll-restoration-id="current-pond">
            <div className="find-pond">
              <span>池況</span>
              <Button
                variant="ghost"
                size="sm"
                className="icon-btn"
                onClick={() => changeView("pond-resize", () => pin(false))}
                title="收合池況"
                aria-label="收合池況"
              >
                <PanelLeftClose size={16} />
              </Button>
            </div>
            <PondPanel layout="inspector" />
          </div>
        )}
        <section
          className={"field-canvas" + (view === "list" ? " list-mode" : "")}
          aria-label="場域工作區"
        >
          {!compact ? (
            <div className="field-head">
              {!pinned && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="icon-btn show-inspector"
                  onClick={() => changeView("pond-resize", () => pin(true))}
                  title="展開池況"
                  aria-label="展開池況"
                >
                  <PanelLeftOpen size={17} />
                </Button>
              )}
              <div className="field-title">
                <h1>場域總覽</h1>
                <span className="sync-time">
                  {ponds.length} 個池位 <i /> {shortDate(board.now)}{" "}
                  {formatTime(board.now).slice(-5)} 更新
                </span>
              </div>
              {view === "list" ? legend : filterButton}
            </div>
          ) : (
            view === "list" && (
              <div className="field-brief">
                {filterButton}
                {viewSwitch}
              </div>
            )
          )}
          {view !== "list" ? (
            <MapFrame
              matchingCodes={matchingCodes}
              request={request}
              key={site + view}
              relief={view === "map"}
              ponds={ponds}
              pick={pick}
            >
              {viewSwitch}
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
                    {!compact && <span className="fine">{list.length} 池</span>}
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
                    {!compact && viewSwitch}
                  </div>
                )}
              </PondList>
            </div>
          )}
          {view !== "list" && <Ruler />}
        </section>
        {compact && view !== "list" && (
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
