import { useDeferredValue, useEffect, useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlarmClock,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  FlaskConical,
  List,
  NotebookPen,
  Plus,
  SlidersHorizontal,
  Wheat,
} from "lucide-react";
import { Button } from "@ui";
import type { WorkItem, WorkStart } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { Loading, Problem, Empty } from "@/components/States";
import { SearchBox } from "@/components/FarmControls";
import { WorkbookButton } from "@/components/WorkbookButton";
import { writable, fmt } from "@/lib/farm";
import { currentMonth, today } from "@/lib/time";
import { WorkEditor } from "./WorkEditor";
import { WorkThread } from "./WorkThread";
import { WorkList } from "./WorkList";
import {
  categories,
  supportsWork,
  matchWork,
  summary,
  measurements,
  quantities,
  workbook,
  priority,
  adjacentMonth,
  type View,
  type StartDraft,
  type Sort,
} from "./records";
import "./logbook.css";

const views = [
  { id: "all", label: "工作單", Icon: List },
  { id: "priority", label: "優先追蹤", Icon: AlarmClock },
  { id: "open", label: "待處理", Icon: CircleDashed },
  { id: "preparation", label: "備餌庫存", Icon: Wheat },
  { id: "algae", label: "藻房月計", Icon: FlaskConical },
] as const;

function Overview({ tab, items, month }: { tab: View; items: WorkItem[]; month: string }) {
  if (tab === "preparation") {
    const open = items.filter((i) => i.start.kind === "preparation" && i.status === "open");
    const ready = open.filter((i) => i.stock > 0).length;
    const waiting = open.filter((i) => !i.steps.some((s) => s.action === "store")).length;
    return (
      <p className="work-hint">
        可領用 {ready} 批 · 未入庫 {waiting} 批。領用後請另行登記實際投餵。
      </p>
    );
  }
  if (tab !== "algae") return null;
  const totals = summary(items, month);
  return (
    <>
      <dl className="output-stats">
        <div>
          <dt>本月已記</dt>
          <dd>{totals.days} 天</dd>
        </div>
        {quantities.map((k) => (
          <div key={k}>
            <dt>{measurements[k]}</dt>
            <dd>{fmt(totals[k])}</dd>
          </div>
        ))}
      </dl>
      <p className="work-hint">月計包含本月開立的有效藻房單，未測項目留空。篩選僅影響下方清單。</p>
    </>
  );
}

export function SiteLogbook() {
  const { site } = useApp();
  return <Logbook key={site} />;
}

function Logbook() {
  const { site, user, queries } = useApp();
  const scope = "logbook/" + site + "/";
  const [month, pick] = useWorkspaceState(scope + "month", currentMonth);
  const [tab, choose] = useWorkspaceState<View>(scope + "view", "all");
  const [filter, setFilter] = useWorkspaceState<WorkStart["kind"] | "">(scope + "category", "");
  const [search, setSearch] = useWorkspaceState(scope + "search", "");
  const [order, sort] = useWorkspaceState<Sort>(scope + "sort", "priority");
  const [focused, setFocused] = useWorkspaceState(scope + "focus", "");
  const [draft] = useWorkspaceState<StartDraft | undefined>("newWork-" + site, undefined);
  const [creating, begin] = useState(false);
  const [opened, inspect] = useState<WorkItem>();
  const [expanded, expand] = useState(false);
  const criteria = useId();
  const table = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLButtonElement>(null);
  const options = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const panel = options.current;
    if (!expanded || !panel) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || !menu.current?.offsetWidth) return;
      expand(false);
      menu.current.focus();
    }
    panel.addEventListener("keydown", dismiss);
    return () => panel.removeEventListener("keydown", dismiss);
  }, [expanded]);
  const max = currentMonth();
  const valid = /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= "1900-01" && month <= max;
  const {
    data: book,
    isPending,
    error,
    refetch,
  } = useQuery(queries.logbook(site, valid ? month : ""));
  const all = book?.items ?? [];
  const selected = opened && all.find((i) => i.start.id === opened.start.id);
  const day = today();
  const deferred = useDeferredValue(search);
  const results = all.filter((i) => matchWork(i, tab, deferred, filter, day));
  const specific = tab === "algae" || tab === "preparation";
  const initialKind = specific ? tab : filter || "handover";
  const counts = {
    all: all.length,
    priority: all.filter((i) => priority(i, day)).length,
    open: all.filter((i) => i.status === "open").length,
    preparation: all.filter((i) => i.start.kind === "preparation").length,
    algae: all.filter((i) => i.start.kind === "algae").length,
  };
  function focusRow() {
    table.current?.querySelector<HTMLButtonElement>("button.work-row")?.focus();
  }
  function leaveThread() {
    inspect(undefined);
    // After a status change the original row can belong to a new group or leave the view.
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      const row = table.current?.querySelector<HTMLButtonElement>("button.work-row[data-selected]");
      if (row) row.focus();
      else
        table.current
          ?.closest(".work-layout")
          ?.querySelector<HTMLInputElement>("input[type=search]")
          ?.focus();
    });
  }
  function clear() {
    setFilter("");
    setSearch("");
  }
  function show(view: View) {
    choose(view);
    clear();
    expand(false);
  }
  function inspectWork(id: string) {
    expand(false);
    setFocused(id);
    inspect(all.find((i) => i.start.id === id));
  }
  return (
    <>
      <div className="work-space">
        <div className="work-layout">
          <h1>場務交班</h1>
          <div className="actions work-actions">
            {writable(user, site) && (
              <Button variant="primary" onClick={() => begin(true)}>
                {draft ? (
                  <>
                    <NotebookPen size={15} aria-hidden />
                    接續草稿
                  </>
                ) : (
                  <>
                    <Plus size={16} aria-hidden />
                    新增場務
                  </>
                )}
              </Button>
            )}
          </div>
          <fieldset className="work-views" aria-label="場務檢視">
            {views
              .filter((v) => supportsWork(site, v.id))
              .map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={tab === id}
                  data-view={id}
                  onClick={() => show(id)}
                >
                  <Icon size={15} aria-hidden />
                  <span>{label}</span>
                  <small data-priority={(id === "priority" && counts[id] > 0) || undefined}>
                    {counts[id]}
                  </small>
                </button>
              ))}
          </fieldset>
          <div
            className="work-filters"
            onFocusCapture={(e) => {
              if (e.target instanceof HTMLInputElement) expand(false);
            }}
          >
            <SearchBox
              value={search}
              onChange={(text) => {
                setSearch(text);
                const toggle = menu.current;
                const list = table.current;
                if (
                  toggle?.offsetWidth &&
                  list &&
                  list.getBoundingClientRect().top < toggle.getBoundingClientRect().bottom
                )
                  list.scrollIntoView({ block: "start" });
              }}
              placeholder="搜尋工作單"
              onEnter={() => requestAnimationFrame(focusRow)}
            />
            <button
              type="button"
              className="work-expand"
              aria-expanded={expanded}
              aria-controls={criteria}
              ref={menu}
              onClick={() => expand(!expanded)}
            >
              <SlidersHorizontal size={15} aria-hidden />
              <span>
                {site === "annan" ? "安南" : "花蓮"} · {valid ? month.replace("-", ".") : "月份"}
              </span>
              <span className="work-tools-name">場別、月份、篩選與匯出</span>
            </button>
          </div>
          <div className="work-reveal" data-visible={expanded}>
            <div>
              <div className="work-options" ref={options} id={criteria}>
                <div className="work-period">
                  <button
                    type="button"
                    disabled={!valid || month === "1900-01"}
                    aria-label="上個月"
                    onClick={() => pick(adjacentMonth(month, -1))}
                  >
                    <ChevronLeft size={15} aria-hidden />
                  </button>
                  <input
                    type="month"
                    aria-label="作業月份"
                    min="1900-01"
                    max={max}
                    value={month}
                    onChange={(e) => pick(e.target.value)}
                  />
                  <button
                    type="button"
                    disabled={!valid || month === max}
                    aria-label="下個月"
                    onClick={() => pick(adjacentMonth(month, 1))}
                  >
                    <ChevronRight size={15} aria-hidden />
                  </button>
                  {month !== max && (
                    <button type="button" className="work-now" onClick={() => pick(max)}>
                      本月
                    </button>
                  )}
                </div>
                <div className="work-criteria">
                  {!specific && (
                    <select
                      className="work-scope"
                      value={tab}
                      aria-label="工作範圍"
                      onChange={(e) => choose(e.target.value as View)}
                    >
                      <option value="all">所有狀態</option>
                      <option value="priority">優先追蹤</option>
                      <option value="open">待處理</option>
                    </select>
                  )}
                  {!specific && (
                    <select
                      value={filter}
                      aria-label="工作類別"
                      onChange={(e) => setFilter(e.target.value as WorkStart["kind"] | "")}
                    >
                      <option value="">所有類別</option>
                      {Object.entries(categories)
                        .filter(([k]) => supportsWork(site, k))
                        .map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                    </select>
                  )}
                  <select
                    aria-label="清單排序"
                    value={order}
                    onChange={(e) => sort(e.target.value as Sort)}
                  >
                    <option value="priority">依優先順序</option>
                    <option value="latest">依更新時間</option>
                  </select>
                </div>
                <div className="work-download">
                  <WorkbookButton
                    name={(user.demo ? "示範_" : "") + site + "_場務_" + month}
                    disabled={!book?.items.length}
                    sheets={() => (book ? workbook(book, user.demo) : [])}
                  />
                </div>
              </div>
            </div>
          </div>
          <div className="work-results" ref={table}>
            {!valid ? (
              <Empty title="請選擇有效的作業月份" />
            ) : !book && error ? (
              <Problem error={error} retry={() => void refetch()} />
            ) : isPending ? (
              <Loading />
            ) : (
              <>
                {error && (
                  <p className="work-hint" role="alert">
                    目前顯示上次取得的工作單。
                    <button className="inline-link" type="button" onClick={() => void refetch()}>
                      重試
                    </button>
                  </p>
                )}
                <Overview tab={tab} items={all} month={month} />
                {(filter || search || tab === "priority" || tab === "open") && (
                  <div className="work-matches">
                    <output>
                      {tab === "priority" ? "優先追蹤 · " : tab === "open" ? "待處理 · " : ""}
                      {filter && categories[filter] + " · "}符合 {results.length} 筆
                    </output>
                    <button
                      type="button"
                      onClick={() => {
                        if (tab === "priority" || tab === "open") choose("all");
                        clear();
                      }}
                    >
                      清除篩選
                    </button>
                  </div>
                )}
                {results.length ? (
                  <WorkList
                    key={[month, tab, order, filter, deferred].join("/")}
                    items={results}
                    day={day}
                    sort={order}
                    search={deferred}
                    active={opened?.start.id || focused}
                    inspect={inspectWork}
                  />
                ) : (
                  <Empty
                    title={
                      tab === "priority" && !filter && !search
                        ? "沒有需要優先追蹤的工作"
                        : "沒有相符的工作單"
                    }
                    detail={
                      tab === "priority"
                        ? "逾期、今日到期或尚未結案的異常會顯示在這裡。"
                        : "可以調整月份、檢視項目或搜尋文字。"
                    }
                  />
                )}
                <p className="work-note">
                  本月有異動及前期未結案的工作均列入。狀態與庫存顯示目前值，Excel
                  匯出當月全部工作與回覆。
                </p>
              </>
            )}
          </div>
        </div>
      </div>
      {creating && (
        <WorkEditor
          initialKind={initialKind}
          close={() => begin(false)}
          saved={(w) => {
            pick(w.at.slice(0, 7));
            show(w.kind === "preparation" || w.kind === "algae" ? w.kind : "all");
            setFocused(w.id);
          }}
        />
      )}
      {opened && (
        <WorkThread
          key={opened.start.id}
          item={selected ?? opened}
          missing={!selected}
          search={deferred}
          exit={leaveThread}
        />
      )}
    </>
  );
}
