import { PageTitle } from "@/app/HeaderActions";
import { useDeferredValue, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { NotebookPen, Plus } from "lucide-react";
import { Button } from "@ui";
import type { WorkItem } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { Loading, Problem, Empty } from "@/components/States";
import { writable, fmt } from "@/lib/farm";
import { today } from "@/lib/time";
import { WorkEditor } from "./WorkEditor";
import { WorkThread } from "./WorkThread";
import { WorkList } from "./WorkList";
import { WorkToolbar } from "./WorkToolbar";
import { useWorkFilters, type WorkFilters } from "./useWorkFilters";
import {
  categories,
  matchWork,
  summary,
  measurements,
  quantities,
  type View,
  type StartDraft,
} from "./records";
import "./logbook.css";

function Overview({ tab, items, month }: { tab: View; items: WorkItem[]; month: string }) {
  if (tab === "preparation") {
    const open = items.filter((i) => i.start.kind === "preparation" && i.status === "open");
    const ready = open.filter((i) => i.stock > 0).length;
    const waiting = open.filter((i) => !i.steps.some((s) => s.action === "store")).length;
    return (
      <p className="work-hint">
        可領用 {ready} 批 · 未入庫 {waiting} 批。投餵請另記。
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
      <p className="work-hint">僅計本月開立的有效單，未測留空。篩選僅限清單。</p>
    </>
  );
}

type ResultsProps = {
  all: WorkItem[];
  day: string;
  filters: WorkFilters;
  deferred: string;
  active: string;
  inspect: (id: string) => void;
};

function WorkResults({ all, day, filters, deferred, active, inspect }: ResultsProps) {
  const { tab, month, filter, search, order } = filters;
  const results = all.filter((i) => matchWork(i, tab, deferred, filter, day));
  return (
    <>
      <Overview tab={tab} items={all} month={month} />
      {(filter || search) && (
        <div className="work-matches">
          <output>
            {filter && categories[filter] + " · "}符合 {results.length} 筆
          </output>
          <button type="button" onClick={filters.reset}>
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
          active={active}
          inspect={inspect}
        />
      ) : (
        <Empty
          title={
            tab === "priority" && !filter && !search ? "沒有需要優先追蹤的工作" : "沒有相符的工作單"
          }
          detail={
            tab === "priority"
              ? "逾期、今日到期或尚未結案的異常會顯示在這裡。"
              : "可以調整月份、檢視項目或搜尋文字。"
          }
        />
      )}
      <p className="work-note">
        包含本月異動及前期未結案的工作。狀態與庫存為目前值，Excel 匯出全月紀錄與回覆。
      </p>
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
  const filters = useWorkFilters(scope);
  const { month, valid, search, expand } = filters;
  const [focused, setFocused] = useWorkspaceState(scope + "focus", "");
  const [draft] = useWorkspaceState<StartDraft | undefined>("newWork-" + site, undefined);
  const [creating, begin] = useState(false);
  const [opened, inspect] = useState<WorkItem>();
  const table = useRef<HTMLDivElement>(null);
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
  function leaveThread() {
    inspect(undefined);
    // After a status change the original row can belong to a new group or leave the view.
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      const row = table.current?.querySelector<HTMLButtonElement>(
        "button.work-row:not([data-folded] *)[data-selected]",
      );
      if (row) row.focus();
      else
        table.current
          ?.closest(".work-layout")
          ?.querySelector<HTMLInputElement>("input[type=search]")
          ?.focus();
    });
  }
  function inspectWork(id: string) {
    expand(false);
    setFocused(id);
    inspect(all.find((i) => i.start.id === id));
  }
  const action = draft ? "接續草稿" : "新增場務";
  return (
    <>
      <div className="work-space">
        <div className="work-layout">
          <div className="work-page-bar" data-page-bar>
            <PageTitle>場務交班</PageTitle>
            <div className="actions work-actions">
              {writable(user, site) && (
                <Button
                  className="page-create"
                  variant="primary"
                  aria-label={action}
                  onClick={() => begin(true)}
                >
                  {draft ? <NotebookPen size={16} aria-hidden /> : <Plus size={16} aria-hidden />}
                  <span>{action}</span>
                </Button>
              )}
            </div>
            <WorkToolbar
              filters={filters}
              book={book}
              day={day}
              table={table}
              appliedSearch={deferred}
            />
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
                <WorkResults
                  all={all}
                  day={day}
                  filters={filters}
                  deferred={deferred}
                  active={opened?.start.id || focused}
                  inspect={inspectWork}
                />
              </>
            )}
          </div>
        </div>
      </div>
      {creating && (
        <WorkEditor
          initialKind={filters.initialKind}
          close={() => begin(false)}
          saved={(w) => {
            filters.pick(w.at.slice(0, 7));
            filters.show(w.kind === "preparation" || w.kind === "algae" ? w.kind : "all");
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
