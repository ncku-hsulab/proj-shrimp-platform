import { PastPond } from "@/components/HistoricalLedger";
import { CycleStartButton } from "@/components/CycleStartButton";
import { useJump } from "@/hooks/useJump";
import { PondCode } from "@/components/PondCode";
import { WallButton } from "../overview/WallButton";
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarRange, ChartSpline, ClipboardList, Printer, Scale, Wheat } from "lucide-react";
import { Button, DatePicker, Segments, Selector } from "@ui";
import type { Cycle } from "@/api/types";
import { requestPrint } from "@/lib/print";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { ExportTools } from "@/components/ExportTools";
import { ReportHeader } from "@/components/ReportHeader";
import { Loading, Empty, Problem } from "@/components/States";
import { sites, statusNames } from "@/lib/farm";
import { currentMonth } from "@/lib/time";
import { FeedingReport } from "./FeedingReport";
import { WeightReport, WorkReport } from "./FieldReadings";
import { ReportActions } from "./ReportActions";
import { ReportScope } from "./ReportScope";
import { ReportTrends } from "./ReportTrends";
import { reportData } from "./reportData";
import "./reports.css";

const views = [
  { value: "trends", label: "趨勢", Icon: ChartSpline },
  { value: "feeding", label: "投餵", Icon: Wheat },
  { value: "weights", label: "秤重", Icon: Scale },
  { value: "work", label: "作業", Icon: ClipboardList },
] as const;
type View = (typeof views)[number]["value"];
const tabs = views.map(({ value, label, Icon }) => ({
  value,
  label: (
    <>
      <Icon size={16} aria-hidden />
      {label}
    </>
  ),
}));

function CycleDates({ cycle }: { cycle: Cycle }) {
  return (
    <span className="cycle-dates">
      <time dateTime={cycle.openedAt}>{cycle.openedAt.slice(0, 10)}</time>
      <span className="sr-only"> 至 </span>
      <span aria-hidden="true" className="cycle-rule" />
      {cycle.closedAt ? (
        <time dateTime={cycle.closedAt}>{cycle.closedAt.slice(0, 10)}</time>
      ) : (
        "目前"
      )}
    </span>
  );
}

export function Reports() {
  const { board, user, notice, queries, site, select, selected: p } = useApp();
  const jump = useJump();
  const navigate = useNavigate();
  const [, setSiteMonth] = useWorkspaceState("siteMonth/" + site, currentMonth);
  const [month, setMonth] = useWorkspaceState("reportMonth/" + site, "");
  const [cycle, setCycle] = useWorkspaceState("reportCycle/" + site, "");
  const [view, setView] = useWorkspaceState<View>("reportView/" + site, "trends");
  const [direction, move] = useState("next");
  const requested = cycle.startsWith(p.code + "/") ? cycle.slice(p.code.length + 1) : "";
  const query = useQuery(
    queries.pond(site, p.code, { cycle: requested || undefined, month: month || undefined }),
  );
  const detail = reportData(query);
  const current = detail?.cycles.find((c) => c.id === detail.current);
  // FeedCalendar subscribes to the same query. Printing from a different tab
  // must wait for its active dates as well as the pond measurements.
  const calendar = useQuery(queries.month(site, current ? month : ""));
  const printable = !!current && (!month || !!reportData(calendar));
  const latest = current?.closedAt?.slice(0, 7) || currentMonth();
  const empty = p.pendingInventory
    ? "在養狀況待核對"
    : detail?.cycles.length
      ? "目前空池 · 可選擇已封存池期"
      : "尚無池期資料";
  const loading = query.error ? "無法讀取池期" : "讀取池期中";
  const period = current ? <CycleDates cycle={current} /> : detail ? empty : loading;
  const title =
    (user.demo ? "示範_" : "") +
    sites[site] +
    "_" +
    p.code +
    "_" +
    (current?.openedAt.slice(0, 10) ?? "空池") +
    "_" +
    (month || "整期");

  function show(next: View) {
    const index = (v: View) => views.findIndex((item) => item.value === v);
    move(index(view) < index(next) ? "next" : "previous");
    setView(next);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function changePeriod(value: string) {
    setCycle(value ? p.code + "/" + value : "");
  }

  return (
    <>
      <style media="print">{"@page {size:A4 portrait;margin:12mm}"}</style>
      <ReportHeader
        title="池期報表"
        tabs={
          current && (
            <Segments name="池期檢視" indicator="capsule" items={tabs} value={view} choose={show} />
          )
        }
        actions={
          <ExportTools
            extra={
              <Button
                onClick={() => {
                  if (month) setSiteMonth(month);
                  void navigate({ to: "/month" });
                }}
              >
                <CalendarRange size={16} />
                全場月結
              </Button>
            }
          >
            <WallButton />
            {!printable && current && calendar.error && (
              <Button onClick={() => void calendar.refetch()}>重試投料月曆</Button>
            )}
            {!printable && (
              <span className="fine">
                {!current ? (detail ? "選擇池期後可列印報表" : loading) : "尚未取得投料月曆"}
              </span>
            )}
            <Button
              disabled={!printable}
              onClick={() =>
                requestPrint(() => notice("若未出現列印視窗，請在瀏覽器選單選擇「列印」。", "info"))
              }
            >
              <Printer size={16} />
              列印
            </Button>
            <ReportActions detail={detail} pond={p} month={month} title={title} />
          </ExportTools>
        }
      >
        <span className="cycle-site">{sites[site]} · </span>
        <PondCode code={p.code} /> · {month || "整期"} · {period}
      </ReportHeader>
      <ReportScope
        label="報表條件"
        site={sites[site]}
        pond={p.code}
        period={month || "整期"}
        detail={period}
        retry={detail && query.error ? () => void query.refetch() : undefined}
      >
        <div className="cycle-filters toolbar">
          <Selector
            aria-label="池缸"
            value={p.code}
            onValueChange={(code) => {
              select(site, code);
              setCycle("");
            }}
          >
            {board.ponds
              .filter((x) => x.site === site)
              .map((x) => (
                <option key={x.code} value={x.code}>
                  {x.code} · {x.pendingInventory ? "待核對" : statusNames[x.status]}
                </option>
              ))}
          </Selector>
          <Selector aria-label="養殖期" value={requested} onValueChange={changePeriod}>
            <option value="">
              {p.cycleId ? "目前池期" : p.pendingInventory ? "尚未開期" : "目前空池"}
            </option>
            {detail?.cycles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.openedAt.slice(0, 10)} 至 {c.closedAt?.slice(0, 10) ?? "目前"}
                {c.closedAt ? " · 已封存" : ""}
              </option>
            ))}
          </Selector>
          <DatePicker
            aria-label="報表月份"
            kind="month"
            max={currentMonth()}
            value={month}
            onValueChange={setMonth}
          />
          <Button variant="secondary" onClick={() => setMonth(month ? "" : latest)}>
            {month ? "整期" : current?.closedAt ? "末月" : "本月"}
          </Button>
        </div>
      </ReportScope>
      {!detail && query.error ? (
        <Problem error={query.error} retry={() => void query.refetch()} />
      ) : !detail ? (
        <Loading />
      ) : !current && p.pendingInventory ? (
        <section className="stack">
          <PastPond code={p.code} month={month} />
          <h3>{p.code} 現況待盤點</h3>
          <p>請先核對在養批次與尾數，再登記入池。</p>
          <div className="toolbar">
            <CycleStartButton inventory="核對在池批次" code={p.code} />
            <CycleStartButton code={p.code} />
            <Button variant="ghost" onClick={() => jump.archive(p)}>
              查看本池原表
            </Button>
          </div>
        </section>
      ) : !current ? (
        <div className="panel">
          <Empty
            title={detail.cycles.length ? "此池目前沒有養殖期" : "尚無池期資料"}
            detail={
              detail.cycles.length
                ? "從「養殖期」選擇已封存的紀錄。"
                : "放養或移入後，這裡會顯示秤重、投料與水質。"
            }
          />
        </div>
      ) : (
        <div className="report-content" data-direction={direction}>
          {current.closedAt && (
            <div className="hint">
              已於 {current.closedAt.slice(0, 10)} 清池封存 · {current.reason}
            </div>
          )}

          {/* Keep the chart and calendar mounted so moving between views needs
              no new request and printing always includes the complete report. */}
          <div className="cycle-panel" data-active={view === "trends"}>
            <ReportTrends
              board={board}
              m={detail.metrics}
              water={detail.water}
              latest={latest}
              chooseMonth={setMonth}
            />
          </div>
          <div className="cycle-panel" data-active={view === "feeding"}>
            <FeedingReport
              pond={p}
              cycle={current}
              m={detail.metrics}
              latest={latest}
              chooseMonth={setMonth}
              stale={!!query.error}
            />
          </div>
          <div className="cycle-panel" data-active={view === "weights"}>
            <WeightReport detail={detail} pond={p} cycle={current} />
          </div>
          <div className="cycle-panel" data-active={view === "work"}>
            <WorkReport detail={detail} pond={p} cycle={current} latest={latest} />
          </div>
        </div>
      )}
      {user.archive && !p.pendingInventory && <PastPond code={p.code} month={month} />}
    </>
  );
}
