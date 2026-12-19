import { useCallback, useDeferredValue, useMemo, useEffect, useState, lazy, Suspense } from "react";
import {
  LayoutGrid,
  List,
  Plus,
  Search,
  ArrowRight,
  ChevronDown,
  Box,
  Check,
  AlertCircle,
  History,
  ClipboardCheck,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { Button, Dialog } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { matchesPond, sites, writable, statusNames } from "@/lib/farm";
import { shortDate, formatTime } from "@/lib/time";
import { SearchBox, Segments, Status } from "@/components/FarmControls";
import { PondPeek } from "./PondPeek";
import { MapFrame } from "./MapFrame";
import { PondList } from "./PondList";
import { PondPanel } from "./PondPanel";
import type { Pond } from "@/api/types";
import { Empty } from "@/components/States";
import "./overview.css";

const Rounds = lazy(() => import("@/features/rounds/Rounds").then((m) => ({ default: m.Rounds })));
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
  const { board, site, selected, select, user, edit, api, client, notice } = useApp();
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
  const [needle, setNeedle] = useWorkspaceState("pondSearch", "");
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
      if (matchMedia("(max-width: 960px)").matches) setPhoneDetail(true);
    },
    [select, site, setPhoneDetail],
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
  const results = board.ponds
    .filter((p) => matchesPond(p, needle, board.batches))
    .sort((a, b) => Number(b.site === site) - Number(a.site === site));
  const pending = board.shipments.filter((s) => s.target === site && s.received === undefined);
  function found(p?: Pond) {
    if (!p) return;
    select(p.site, p.code);
    setNeedle("");
    if (view === "list") setView("map");
    locate((value) => value + 1);
    setFind(false);
    if (matchMedia("(max-width:960px)").matches) setPhoneDetail(true);
  }
  const counts = (["active", "holding", "empty", "disabled", "attention"] as const).map((k) => ({
    key: k,
    name: k === "attention" ? "待追蹤" : statusNames[k],
    n: ponds.filter((p) => (k === "attention" ? p.attention : p.status === k)).length,
  }));
  const viewSwitch = <Segments name="場域檢視" value={view} items={views} choose={setView} />;
  return (
    <>
      <div className="field-workspace">
        <section
          className={"field-canvas" + (view === "list" ? " list-mode" : "")}
          aria-label="場域工作區"
        >
          <svg
            className="field-waves"
            aria-hidden="true"
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
          >
            <defs>
              <path id="contour" d="M-110 585C100 500 17 776 228 812S608 775 771 1065" />
            </defs>
            {Array.from({ length: 18 }, (_, i) => (
              <use
                key={i}
                href="#contour"
                transform={"translate(" + -i * 7 + " " + (35 + i * 10) + ")"}
              />
            ))}
            <g transform="translate(1100 1030) rotate(180)">
              {Array.from({ length: 14 }, (_, i) => (
                <use
                  key={i}
                  href="#contour"
                  transform={"translate(" + -i * 8 + " " + (65 + i * 11) + ")"}
                />
              ))}
            </g>
          </svg>
          <div className="field-head">
            <div className="field-title">
              <h1>
                <button className="choose-site" type="button" onClick={() => setSwitching(true)}>
                  {sites[site]} <ChevronDown size={20} />
                </button>
              </h1>
              <span className="sync-time">
                {ponds.length} 個池位 <i /> {shortDate(board.now)} {formatTime(board.now).slice(-5)}{" "}
                更新
              </span>
            </div>
            <div className="field-actions">
              <Button
                variant="ghost"
                className="lookup"
                aria-label="查找池缸"
                title="查找池缸 ( / )"
                onClick={() => setFind(true)}
              >
                <Search size={20} />
              </Button>
              <Button
                variant="ghost"
                className="lookup"
                aria-label="場域回看"
                title="場域回看"
                onClick={() => void navigate({ to: "/history" })}
              >
                <History size={20} />
              </Button>
              {writable(user, site) && (
                <Button
                  className="rounds-action"
                  aria-label="批次巡池"
                  onClick={() => showRounds(true)}
                >
                  <ClipboardCheck size={17} />
                  <span>批次巡池</span>
                </Button>
              )}
              {writable(user, site) && (
                <Button
                  className="entry-action"
                  variant="primary"
                  onClick={() => edit({ pond: selected })}
                >
                  <Plus size={18} />
                  新增紀錄
                </Button>
              )}
            </div>
          </div>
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
                }}
              >
                <i className={key} />
                {name}
                <strong>{n}</strong>
              </button>
            ))}
          </div>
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
              <div className="table-search">
                <SearchBox
                  value={filter}
                  onChange={setFilter}
                  onEnter={() => {
                    if (list[0]) pick(list[0].code);
                  }}
                />
                <span className="fine">{list.length} 池</span>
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
                {viewSwitch}
              </div>
              <PondList ponds={list} pick={pick} />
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
        </section>
        <div className="field-detail" data-scroll-restoration-id="current-pond">
          <PondPanel />
        </div>
        <PondPeek expand={() => setPhoneDetail(true)} />
      </div>
      <Suspense fallback={null}>
        {rounds && (
          <Rounds
            board={board}
            site={site}
            close={() => showRounds(false)}
            save={async (items) => {
              try {
                await api.rounds(items);
                await client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "session" });
                notice("已儲存 " + items.length + " 池巡池紀錄");
              } catch (error) {
                await client.invalidateQueries({ queryKey: ["board"] });
                throw error;
              }
            }}
          />
        )}
      </Suspense>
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
      <Dialog
        open={find}
        onOpenChange={setFind}
        title="查找池缸"
        description="可輸入池號、區域、母蝦眼標或家系，跨場查找。"
      >
        <div className="stack">
          <SearchBox
            value={needle}
            onChange={setNeedle}
            onEnter={() => found(results[0])}
            placeholder="例如 NR2-3、E1、A17"
          />
          <div className="find-list">
            {results.map((p) => (
              <button
                type="button"
                onClick={() => found(p)}
                key={p.site + p.code}
                className="split"
              >
                <b>{p.code}</b>
                <span className="muted">
                  {sites[p.site]} · {p.zone}
                </span>
                <Status pond={p} />
              </button>
            ))}
            {!results.length && <Empty title="找不到池缸" />}
          </div>
        </div>
      </Dialog>
    </>
  );
}
