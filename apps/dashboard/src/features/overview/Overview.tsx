import {
  useCallback,
  useDeferredValue,
  useMemo,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import {
  LayoutGrid,
  List,
  PanelLeftClose,
  PanelLeftOpen,
  ArrowRight,
  ChevronDown,
  Box,
  Check,
  AlertCircle,
  SlidersHorizontal,
} from "lucide-react";
import { createPortal } from "react-dom";
import { FindTrigger, Lookup } from "./Lookup";
import { useCompact } from "@/hooks/useCompact";
import { RoundsDialog } from "@/features/rounds/RoundsDialog";
import { useNavigate } from "@tanstack/react-router";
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
import { PondPanel } from "./PondPanel";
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

const navSlot = () => document.getElementById("handheld-title");
function watchNav(update: () => void) {
  const observer = new MutationObserver(update);
  const header = document.querySelector(".masthead");
  if (header) observer.observe(header, { childList: true });
  return () => observer.disconnect();
}

export function Overview() {
  const { board, site, selected, select } = useApp();
  const [pinned, pin] = useWorkspaceState("pinPond", true);
  const [rounds, showRounds] = useState(false);
  const navigate = useNavigate();
  const [view, setView] = useWorkspaceState<"map" | "flat" | "list">("overviewView", "map");
  const [filter, setFilter] = useWorkspaceState("overviewQuery-" + site, "");
  const [status, setStatus] = useWorkspaceState<Pond["status"] | "attention" | "">(
    "overviewStatus-" + site,
    "",
  );
  const [switching, setSwitching] = useState(false);
  const [request, locate] = useState(0);
  const [find, setFind] = useState(false);
  const compact = useCompact();
  const slot = useSyncExternalStore(watchNav, navSlot, () => null);
  const [filters, showFilters] = useState(false);
  const [fromLabel, consume] = useWorkspaceState("phoneDetail", false);
  const [phoneDetail, setPhoneDetail] = useState(fromLabel);
  useEffect(() => {
    if (fromLabel) consume(false);
  }, [fromLabel, consume]);
  useEffect(() => {
    function searchKeys(e: KeyboardEvent) {
      if (
        document.querySelector('[role="dialog"]') ||
        !(e.target instanceof Element) ||
        e.target.closest("input,select,textarea,[contenteditable]")
      )
        return;
      if (e.key === "/" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        setFind(true);
      }
    }
    window.addEventListener("keydown", searchKeys);
    return () => window.removeEventListener("keydown", searchKeys);
  }, []);
  const ponds = useMemo(() => board.ponds.filter((p) => p.site === site), [board, site]);
  const pick = useCallback(
    (code: string) => {
      select(site, code);
      pin(true);
      if (compact && (view === "list" || code === selected.code)) setPhoneDetail(true);
    },
    [select, site, compact, view, selected.code, pin],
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
  const pending = board.shipments.filter((s) => s.target === site && s.received === undefined);
  function found(p?: Pond) {
    if (!p) return;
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
  const title = (
    <h1>
      <button
        className="choose-site"
        type="button"
        aria-label={sites[site]}
        aria-haspopup="dialog"
        onClick={() => setSwitching(true)}
      >
        {sites[site]}
        <ChevronDown size={16} />
      </button>
    </h1>
  );
  const lookup = <FindTrigger compact={compact} onClick={() => setFind(true)} />;
  const attention = counts.find((s) => s.key === "attention")?.n ?? 0;
  const filterLabel = counts.find((s) => s.key === status)?.name;
  const legend = (
    <div className="legend">
      {counts.map(({ key, name, n }) => (
        <button
          key={key}
          type="button"
          aria-pressed={view === "list" && status === key}
          onClick={() => {
            setStatus(status === key && view === "list" ? "" : key);
            setView("list");
            setFilter("");
            showFilters(false);
          }}
        >
          <i className={key} />
          {name}
          <strong>{n}</strong>
        </button>
      ))}
    </div>
  );
  const viewSwitch = (
    <Segments group="plan-modes" name="場域檢視" value={view} items={views} choose={setView} />
  );
  return (
    <>
      <div className="field-workspace" data-inspector={pinned || undefined}>
        {compact &&
          slot &&
          createPortal(
            <>
              {title}
              {view !== "list" && lookup}
            </>,
            slot,
          )}
        {!compact && pinned && (
          <div className="field-detail" data-scroll-restoration-id="current-pond">
            <div className="find-pond">
              {lookup}
              <Button
                variant="ghost"
                size="sm"
                className="icon-btn"
                onClick={() => pin(false)}
                title="收合池況"
                aria-label="收合池況"
              >
                <PanelLeftClose size={16} />
              </Button>
            </div>
            <PondPanel rounds={() => showRounds(true)} />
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
                  onClick={() => pin(true)}
                  title="展開池況"
                  aria-label="展開池況"
                >
                  <PanelLeftOpen size={17} />
                </Button>
              )}
              <div className="field-title">
                {title}
                <span className="sync-time">
                  {ponds.length} 個池位 <i /> {shortDate(board.now)}{" "}
                  {formatTime(board.now).slice(-5)} 更新
                </span>
              </div>
              {!pinned && lookup}
              {legend}
            </div>
          ) : (
            <div className="field-brief">
              <button
                type="button"
                className="brief-scope"
                onClick={() => showFilters(true)}
                aria-haspopup="dialog"
                title="依池況篩選"
              >
                <SlidersHorizontal size={15} />
                {view === "list" && filterLabel ? filterLabel : "全場"}{" "}
                {view === "list" ? list.length : ponds.length} 池
                <span className="sr-only">，依池況篩選</span>
              </button>
              {view !== "list" && attention > 0 && (
                <button
                  type="button"
                  className="brief-attention"
                  onClick={() => {
                    setView("list");
                    setFilter("");
                    setStatus("attention");
                  }}
                >
                  <i />
                  {attention} 待追蹤
                </button>
              )}
              {view !== "list" && (
                <time dateTime={board.now}>{formatTime(board.now).slice(-5)} 更新</time>
              )}
              {view === "list" && viewSwitch}
            </div>
          )}
          {view !== "list" ? (
            <MapFrame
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
          {pending.length > 0 && (
            <button
              className="inbound-note"
              type="button"
              onClick={() => void navigate({ to: "/transfers" })}
            >
              <AlertCircle size={17} />有 {pending.length} 筆跨場送達待簽收 <ArrowRight size={15} />
            </button>
          )}
          {view !== "list" && <Ruler />}
        </section>
        {compact && view !== "list" && <PondPeek expand={() => setPhoneDetail(true)} />}
      </div>
      {rounds && <RoundsDialog close={() => showRounds(false)} />}
      <Dialog open={filters} onOpenChange={showFilters} title="依池況篩選">
        <div className="status-options">
          <button
            type="button"
            onClick={() => {
              setFilter("");
              setStatus("");
              setView("list");
              showFilters(false);
            }}
          >
            全部池位<strong>{ponds.length}</strong>
          </button>
          {legend}
        </div>
      </Dialog>
      <Dialog open={phoneDetail} onOpenChange={setPhoneDetail} title={selected.code + " 池況"}>
        <PondPanel />
      </Dialog>
      <Dialog open={switching} onOpenChange={setSwitching} title="切換場域">
        <div className="site-menu">
          {(["annan", "hualien"] as const).map((s) => (
            <button
              className="split"
              type="button"
              key={s}
              onClick={() => {
                select(s);
                setSwitching(false);
              }}
            >
              <span>
                <b>{sites[s]}</b>
                <small>
                  {s === "annan" ? "繁殖、育苗與留種" : "育成、抽樣與收成"} ·{" "}
                  {board.ponds.filter((p) => p.site === s).length} 池
                </small>
              </span>
              {site === s ? <Check size={20} /> : <ArrowRight size={17} />}
            </button>
          ))}
        </div>
      </Dialog>
      <Lookup open={find} close={() => setFind(false)} choose={found} />
    </>
  );
}
