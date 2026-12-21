import { PageTitle } from "@/app/HeaderActions";
import { PondCode } from "@/components/PondCode";
import { useSheetStep } from "@/hooks/useSheetStep";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, ChevronRight, Download, Plus } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Selector, DatePicker, Button, Dialog, Field, Segments } from "@ui";
import type { Pond, WorkItem, Event } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState, useWorkspaceWriter } from "@/app/state";
import { Empty, Loading, Problem } from "@/components/States";
import { WorkEditor } from "@/features/logbook/WorkEditor";
import { WorkThread } from "@/features/logbook/WorkThread";
import { useJump } from "@/hooks/useJump";
import { sites, writable, fmt } from "@/lib/farm";
import { inStage, scopeStage, stageLabel, stages, stageScope } from "@/lib/workflow";
import { currentMonth, shortDate, today } from "@/lib/time";
import { saveCsv } from "@/lib/download";
import { allPonds } from "@/features/month/summary";
import { timeline, lastDate, type Note } from "./timeline";
import "@/features/logbook/logbook.css";
import { JournalCalendar } from "./JournalCalendar";
import "./journal.css";

const views = [
  { value: "days", label: "時間軸" },
  { value: "month", label: "整月彙整" },
] as const;
type View = (typeof views)[number]["value"];

function NewNote({
  ponds,
  pond,
  month,
  notes,
  close,
  field,
}: {
  ponds: Pond[];
  pond: string;
  month: string;
  notes: Event[];
  close: () => void;
  field: () => void;
}) {
  const { edit, selected } = useApp();
  const { sheet, advance } = useSheetStep(close);
  const end = lastDate(month, today());
  const active = ponds.filter(
    (p) => p.status === "active" && p.openedAt && p.openedAt.slice(0, 10) <= end,
  );
  const [code, pick] = useState(
    pond || active.find((p) => p.code === selected.code)?.code || active[0]?.code || "",
  );
  const target = active.find((p) => p.code === code);
  const existing =
    target &&
    notes.find(
      (e) =>
        e.pond === code &&
        e.cycleId === target.cycleId &&
        e.data.observation?.journal?.kind === "monthly",
    );
  function begin(monthly: boolean) {
    if (!target) return;
    advance(() =>
      edit({
        pond: target,
        kind: "journal",
        journalKind: monthly ? "monthly" : "operation",
        journalDate: end,
        event: monthly ? existing : undefined,
      }),
    );
  }
  return (
    <Dialog title="新增記事" description={month} {...sheet}>
      <Field label="池位">
        <Selector value={code} onValueChange={(nextChoice) => pick(nextChoice)}>
          {!target && (
            <option value={code}>{code ? code + " · 無可登記的池期" : "沒有可登記的池期"}</option>
          )}
          {active.map((p) => (
            <option key={p.code} value={p.code}>
              {p.code} · {p.zone}
            </option>
          ))}
        </Selector>
      </Field>
      <div className="tray">
        <button type="button" disabled={!target} onClick={() => begin(false)}>
          池邊備註與處置
          <ChevronRight size={16} />
        </button>
        <button
          type="button"
          disabled={!target || (!!existing && existing.source !== "manual")}
          onClick={() => begin(true)}
        >
          {existing ? "更正本月池月記" : "撰寫池月記"}
          <ChevronRight size={16} />
        </button>
        <button type="button" onClick={() => advance(field)}>
          全場記事與交班
          <ChevronRight size={16} />
        </button>
      </div>
    </Dialog>
  );
}

export function Journal() {
  const { site } = useApp();
  return <MonthJournal key={site} />;
}
function MonthJournal() {
  const { board, site, user, queries, inspect } = useApp();
  const write = useWorkspaceWriter();
  const jump = useJump();
  const reduce = useReducedMotion();
  const [month, setMonth] = useWorkspaceState("diaryMonth/" + site, currentMonth);
  const [scope, select] = useWorkspaceState("diaryPond/" + site, "");
  const [view, setView] = useWorkspaceState<View>("diaryView/" + site, "days");
  const [adding, add] = useState(false);
  const [creating, create] = useState(false);
  const [thread, open] = useState<WorkItem>();
  const valid =
    /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= "1900-01" && month <= currentMonth();
  const book = useQuery(queries.logbook(site, valid ? month : ""));
  const stage = site === "annan" ? scopeStage(scope) : undefined;
  const pond = stage ? "" : scope;
  const diary = useQuery(queries.diary(site, valid ? month : "", pond));
  const report = useQuery(queries.month(site, valid ? month : ""));
  const ponds = board.ponds.filter((p) => p.site === site);
  const days = useMemo(() => {
    if (!diary.data || !book.data) return [];
    const all = timeline(diary.data, book.data.items);
    if (!stage) return all;
    const codes = new Set(board.ponds.filter((p) => inStage(p, site, stage)).map((p) => p.code));
    // The daily total covers the whole site, so count only what is shown.
    return all.flatMap((day) => {
      const notes = day.notes.filter((n) => n.pond && codes.has(n.pond));
      return notes.length ? [{ ...day, notes, count: notes.length }] : [];
    });
  }, [diary.data, book.data, stage, board.ponds, site]);
  const notes = days.flatMap((d) => d.notes);
  const entries = days.reduce((sum, d) => sum + d.count, 0);
  const current = thread && book.data?.items.find((i) => i.start.id === thread.start.id);
  const rows =
    report.data?.rows.filter((r) =>
      stage
        ? ponds.some((p) => p.code === r.pond && inStage(p, site, stage))
        : !pond || r.pond === pond,
    ) ?? [];
  const metrics = allPonds(rows);
  const error = diary.error || book.error;
  const canWrite = useApp().area === "work" && writable(user, site);
  function note(item: Note) {
    return (
      <button
        key={item.key}
        className="journal-note"
        type="button"
        onClick={() => (item.event ? inspect(item.event) : open(item.work))}
      >
        <b>
          <span>{item.pond || "全場"}</span> · {item.subject}
        </b>
        <time dateTime={item.at}>
          {view === "month" && shortDate(item.at) + " "}
          {item.at.slice(11, 16)}
        </time>
        <span>{item.text}</span>
        <small>{item.actor}</small>
        <ChevronRight aria-hidden size={15} />
      </button>
    );
  }
  function download() {
    saveCsv(
      (user.demo ? "示範_" : "") +
        sites[site] +
        "_" +
        (stage ? stageLabel[stage] : pond || "全場") +
        "_" +
        month +
        "_月記",
      [
        ["日期時間", "場別", "池位", "類別", "內容", "登記人", "原始識別碼"],
        ...notes
          .toReversed()
          .map((n) => [n.at, sites[site], n.pond || "全場", n.subject, n.text, n.actor, n.key]),
      ],
    );
  }
  return (
    <div className="journal-page">
      <div className="diary-controls">
        <PageTitle>月記</PageTitle>
        <Segments indicator="capsule" name="月記檢視" items={views} value={view} choose={setView} />
        <div className="diary-filters">
          <DatePicker
            clearable={false}
            kind="month"
            aria-label="記事月份"
            value={month}
            onValueChange={setMonth}
            min="1900-01"
            max={currentMonth()}
          />
          <Selector aria-label="記事池位" value={scope} onValueChange={select}>
            <option value="">全場</option>
            {site === "annan" && (
              <optgroup label="階段">
                {stages.map((s) => (
                  <option key={s} value={stageScope(s)}>
                    {stageLabel[s]}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="池位">
              {ponds.map((p) => (
                <option key={p.code} value={p.code}>
                  <PondCode code={p.code} />
                </option>
              ))}
            </optgroup>
          </Selector>
        </div>
        <div className="actions">
          <Button
            variant="ghost"
            className="icon-btn"
            aria-label="匯出月記 CSV"
            title="匯出月記 CSV"
            disabled={!notes.length}
            onClick={download}
          >
            <Download size={17} />
          </Button>
          {canWrite && (
            <Button
              variant="primary"
              className="page-create"
              aria-label="記事"
              size="sm"
              disabled={!valid || !diary.data || !!error}
              onClick={() => add(true)}
            >
              <Plus size={17} />
              <span>記事</span>
            </Button>
          )}
        </div>
      </div>
      <AnimatePresence
        mode="wait"
        initial={false}
        onExitComplete={() => window.scrollTo({ top: 0, behavior: "instant" })}
      >
        <motion.div
          key={[month, scope, view].join("/")}
          className="diary-body"
          initial={{ opacity: 0, y: reduce ? 0 : 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: reduce ? 0 : -3 }}
          transition={{ duration: reduce ? 0 : 0.15 }}
        >
          {!valid ? (
            <Empty title="請選擇已開始的月份" />
          ) : error ? (
            <Problem
              error={error}
              retry={() => {
                void diary.refetch();
                void book.refetch();
              }}
            />
          ) : !diary.data || !book.data ? (
            <Loading />
          ) : view === "month" ? (
            <div className="diary-layout">
              <div className="diary-aside">
                {report.error ? (
                  <Problem error={report.error} retry={() => void report.refetch()} />
                ) : report.data ? (
                  <div className="diary-summary">
                    <dl>
                      <div>
                        <dt>作業紀錄</dt>
                        <dd>
                          {fmt(entries)} <small>筆</small>
                        </dd>
                      </div>
                      <div>
                        <dt>水質量測</dt>
                        <dd>
                          {fmt(metrics.water)} <small>筆</small>
                        </dd>
                      </div>
                      <div>
                        <dt>已知實投</dt>
                        <dd>
                          {fmt(metrics.feed !== undefined ? metrics.feed / 1000 : undefined, 3)}{" "}
                          <small>kg</small>
                        </dd>
                      </div>
                      <div>
                        <dt>間捕與收成</dt>
                        <dd>
                          {fmt(metrics.harvested)} <small>尾</small>
                        </dd>
                      </div>
                    </dl>
                    <Link
                      to="/month"
                      onClick={() => {
                        write("siteMonth/" + site, month);
                        write("monthSearch/" + site, pond);
                        write("monthFilter/" + site, "");
                      }}
                    >
                      查看月結與缺漏
                      <ArrowUpRight size={15} />
                    </Link>
                  </div>
                ) : (
                  <Loading />
                )}
              </div>
              <div className="diary-notes">
                <h2>池月記</h2>
                {notes.some((n) => n.monthly) ? (
                  notes.filter((n) => n.monthly).map(note)
                ) : (
                  <p className="muted">尚未撰寫池月記</p>
                )}
                <h2>記事與處置</h2>
                {notes.some((n) => !n.monthly) ? (
                  notes
                    .filter((n) => !n.monthly)
                    .toReversed()
                    .map(note)
                ) : (
                  <p className="muted">這個月沒有備註</p>
                )}
              </div>
            </div>
          ) : days.length ? (
            <div className="diary-layout">
              <JournalCalendar days={days} month={month} />
              <div className="diary-days">
                {days.map((day) => (
                  <section
                    key={day.date}
                    id={"journal-" + day.date}
                    className="journal-day"
                    tabIndex={-1}
                    aria-labelledby={"day-title-" + day.date}
                    data-noted={!!day.notes.length || undefined}
                  >
                    <header>
                      <h2 id={"day-title-" + day.date}>
                        <time dateTime={day.date}>{shortDate(day.date)}</time>
                        <span>週{"日一二三四五六"[new Date(day.date).getUTCDay()]}</span>
                      </h2>
                      {!!day.count && (
                        <button
                          type="button"
                          onClick={() =>
                            jump.records({
                              site,
                              pond: pond || undefined,
                              from: day.date,
                              to: day.date,
                            })
                          }
                        >
                          {fmt(day.count)} 筆作業
                          <ChevronRight size={15} aria-hidden />
                        </button>
                      )}
                    </header>
                    {day.notes.map(note)}
                  </section>
                ))}
              </div>
            </div>
          ) : (
            <Empty title="這個月還沒有紀錄" />
          )}
        </motion.div>
      </AnimatePresence>
      {adding && diary.data && (
        <NewNote
          ponds={ponds}
          pond={pond}
          notes={diary.data.notes}
          month={month}
          close={() => add(false)}
          field={() => create(true)}
        />
      )}
      {creating && (
        <WorkEditor
          initialKind="handover"
          date={lastDate(month, today())}
          close={() => create(false)}
          saved={(w) => {
            setMonth(w.at.slice(0, 7));
            if (pond && pond !== w.pond) select(w.pond ?? "");
          }}
        />
      )}
      {thread && (
        <WorkThread
          item={current ?? thread}
          missing={!current}
          search=""
          exit={() => open(undefined)}
        />
      )}
    </div>
  );
}
