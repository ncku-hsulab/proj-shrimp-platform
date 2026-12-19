import { useState, useDeferredValue } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Plus, NotebookPen } from "lucide-react";
import { Button, Field } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { Loading, Problem, Empty } from "@/components/States";
import { SearchBox, SitePicker, Segments } from "@/components/FarmControls";
import { WorkbookButton } from "@/components/WorkbookButton";
import { writable, fmt } from "@/lib/farm";
import { currentMonth, today, formatTime } from "@/lib/time";
import { WorkEditor } from "./WorkEditor";
import { WorkThread } from "./WorkThread";
import {
  categories,
  states,
  matchWork,
  summary,
  measurements,
  quantities,
  workbook,
  type View,
  type StartDraft,
} from "./records";
import "./logbook.css";

export function SiteLogbook() {
  const { site, user, queries } = useApp();
  const [month, pick] = useWorkspaceState("workMonth", currentMonth);
  const [tab, choose] = useWorkspaceState<View>("workView", "all");
  const [filter, setFilter] = useWorkspaceState("workCategory", "");
  const [search, setSearch] = useWorkspaceState("workSearch", "");
  const [creating, begin] = useState(false);
  const [opened, inspect] = useState("");
  const [draft] = useWorkspaceState<StartDraft | undefined>("newWork-" + site, undefined);
  const valid = month >= "1900-01" && month <= currentMonth();
  const {
    data: book,
    isPending,
    error,
    refetch,
  } = useQuery(queries.logbook(site, valid ? month : ""));
  const all = book?.items ?? [];
  const selected = all.find((i) => i.start.id === opened);
  const deferred = useDeferredValue(search);
  const results = all.filter((i) => matchWork(i, tab, deferred, filter));
  const pending = all.filter((i) => i.status === "open");
  const totals = summary(all, month);
  const initialKind = tab === "algae" || tab === "preparation" ? tab : "handover";
  const tabs = [
    { value: "all", label: "工作單" },
    { value: "open", label: "待處理 " + pending.length },
    { value: "preparation", label: "備餌庫存" },
    { value: "algae", label: "藻房月計" },
  ] as const;
  function show(view: View) {
    choose(view);
    setFilter("");
    setSearch("");
  }
  return (
    <>
      <div className="page-head">
        <div>
          <h1>場務交班</h1>
          <p>記錄全場工作、設備與備餌。開啟原單，接續上一班的處理進度。</p>
        </div>
        <div className="actions">
          <WorkbookButton
            name={(user.demo ? "示範_" : "") + site + "_場務_" + month}
            disabled={!book?.items.length}
            sheets={() => (book ? workbook(book, user.demo) : [])}
          />
          {writable(user, site) && (
            <Button variant="primary" onClick={() => begin(true)}>
              {draft ? (
                <>
                  <NotebookPen size={16} />
                  接續草稿
                </>
              ) : (
                <>
                  <Plus size={16} />
                  新增場務
                </>
              )}
            </Button>
          )}
        </div>
      </div>
      <section className="panel work-panel">
        <div className="toolbar inset">
          <SitePicker />
          <Field label="作業月份">
            <input
              type="month"
              min="1900-01"
              max={currentMonth()}
              value={month}
              onChange={(e) => pick(e.target.value)}
            />
          </Field>
          <div className="grow">
            <SearchBox
              value={search}
              onChange={setSearch}
              placeholder="搜尋主旨、設備、批號或回覆"
            />
          </div>
          {(tab === "all" || tab === "open") && (
            <Field label="工作類別">
              <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="">所有類別</option>
                {Object.entries(categories).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        <div className="work-controls split wrap">
          <Segments name="場務檢視" value={tab} items={tabs} choose={show} />
          <span className="fine">{results.length} 筆 · 含先前月份未結案工作</span>
        </div>
        {!valid ? (
          <Empty title="請選擇有效的作業月份" />
        ) : error ? (
          <Problem error={error} retry={() => void refetch()} />
        ) : isPending ? (
          <Loading />
        ) : (
          <>
            {tab === "algae" && (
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
                <p className="fine work-hint">
                  月計採本月新增的有效工作單，未填項不視為零。篩選只影響下方清單。
                </p>
              </>
            )}
            <div className="work-table" data-scroll-restoration-id="work-table">
              <div className="work-row work-labels" aria-hidden="true">
                <span>類別</span>
                <span>工作與最近回覆</span>
                <span>設備、池位或庫存</span>
                <span>最後更新</span>
                <span>目前狀態</span>
                <span />
              </div>
              {results.map((i) => {
                const w = i.start;
                const last = i.steps.at(-1);
                const isLate = i.status === "open" && w.due && w.due < today();
                return (
                  <button
                    key={w.id}
                    type="button"
                    className="work-row"
                    onClick={() => inspect(w.id)}
                  >
                    <span className="work-kind">{categories[w.kind]}</span>
                    <span className="work-text">
                      <b>{w.title}</b>
                      <small>{last?.detail}</small>
                    </span>
                    <span className="work-place">
                      {w.lot ? (
                        <>
                          <b>{w.lot}</b>
                          <small>
                            餘 {fmt(i.stock)} {w.unit}
                          </small>
                        </>
                      ) : w.output ? (
                        <>
                          <b>取用 {fmt(w.output.usedL)} L</b>
                          <small>飽滿度 {w.output.grade ?? "—"}</small>
                        </>
                      ) : (
                        <>
                          {w.pond || "全場"}
                          <small>{w.equipment}</small>
                        </>
                      )}
                    </span>
                    <span className="work-time">
                      {formatTime(i.updated)}
                      <small>{last?.actor}</small>
                    </span>
                    <span className="work-status">
                      <span
                        className={
                          "chip " +
                          (i.status === "done" ? "good" : i.status === "void" ? "disabled" : "todo")
                        }
                      >
                        {states[i.status]}
                      </span>
                      {i.status === "open" && w.due && (
                        <small className={isLate ? "warning-txt" : ""}>
                          {isLate ? "逾期 · " : "期限 "}
                          {w.due}
                        </small>
                      )}
                    </span>
                    <ChevronRight size={16} className="muted" />
                  </button>
                );
              })}
              {!results.length && (
                <Empty title="沒有相符的工作單" detail="可以調整月份、檢視項目或搜尋文字。" />
              )}
            </div>
          </>
        )}
      </section>
      <p className="fine work-note">
        依所選月份列出有作業的工作單與此前未結案項目，狀態及庫存為目前值。Excel
        匯出含全部工作單與回覆。設備交接只留紀錄，未連動現場控制。
      </p>
      {creating && (
        <WorkEditor
          initialKind={initialKind}
          close={() => begin(false)}
          saved={(v) => {
            pick(v.at.slice(0, 7));
            show(v.kind === "preparation" || v.kind === "algae" ? v.kind : "all");
          }}
        />
      )}
      {selected && <WorkThread key={selected.start.id} item={selected} exit={() => inspect("")} />}
    </>
  );
}
