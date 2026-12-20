import { Link } from "@tanstack/react-router";
import { ExportTools } from "@/components/ExportTools";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileJson, ArrowUpRight } from "lucide-react";
import { Button, Field } from "@ui";
import type { MonthRow } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState, useWorkspaceWriter } from "@/app/state";
import { SearchBox, Segments } from "@/components/FarmControls";
import { WorkbookButton } from "@/components/WorkbookButton";
import { Loading, Empty, Problem } from "@/components/States";
import { fmt, sites } from "@/lib/farm";
import { currentMonth } from "@/lib/time";
import { saveCsv, saveJson } from "@/lib/download";
import { ReportScope } from "@/features/reports/ReportScope";
import { reportData } from "@/features/reports/reportData";
import { MonthTable } from "./MonthTable";
import {
  allPonds,
  batchLabels,
  matches,
  monthCsv,
  monthJson,
  monthSheets,
  statuses,
  views,
  type View,
} from "./summary";
import "./month.css";

const notes: Record<View, string> = {
  growth:
    "實投只加總已登記的重量，停餌按 0 計。均重取本月最近一筆，FCR 依前後月末次秤重日計算，例行餵料有缺日時只計入已登記量。",
  stock:
    "單位為尾。場內移池在來源扣除、在目的池增加。跨場按寄出與各池實收分列，交接差額另行核對。帳列尾數包含眼標個體。",
  coverage:
    "投料日按作業日計算，確認停餌也算一日。整日蓄養或無在養存量的日期不列缺日。水質包含例行、複測與月檢。",
};

export function MonthReport() {
  const { site, user, queries, board } = useApp();
  const write = useWorkspaceWriter();
  const [month, setMonth] = useWorkspaceState("siteMonth/" + site, currentMonth);
  const [view, setView] = useWorkspaceState<View>("monthView/" + site, "growth");
  const [filter, setFilter] = useWorkspaceState("monthFilter/" + site, "");
  const [search, setSearch] = useWorkspaceState("monthSearch/" + site, "");
  const selected =
    /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= "1900-01" && month <= currentMonth();
  const query = useQuery(queries.month(site, selected ? month : ""));
  const report = reportData(query);
  const batches = useMemo(() => batchLabels(board), [board]);
  const rows = useMemo(
    () => report?.rows.filter((row) => matches(row, report.site, filter, search, batches)) ?? [],
    [report, filter, search, batches],
  );
  const title = (user.demo ? "示範_" : "") + sites[site] + "_全場月結_" + month;
  const asOf = report ? "資料截至 " + report.asOf.slice(0, 16).replace("T", " ") + "（台北）" : "";
  const conditions = [
    filter === "gap" ? "投料有缺漏" : statuses[filter as keyof typeof statuses],
    search.trim(),
  ]
    .filter(Boolean)
    .join(" · ");
  function clear() {
    setFilter("");
    setSearch("");
  }
  return (
    <>
      <div className="page-head compact-heading export-heading report-heading">
        <div>
          <h1>全場月結</h1>
          <p>
            {sites[site]}
            {asOf && " · " + asOf}
          </p>
        </div>
        <ExportTools>
          <Button
            disabled={!report}
            onClick={() => {
              if (report) saveJson(title, monthJson(report, user.demo, batches));
            }}
          >
            <FileJson size={16} />
            全場 JSON
          </Button>
          <WorkbookButton
            name={title}
            disabled={!report?.rows.length}
            sheets={() => (report ? monthSheets(report, user.demo, batches) : [])}
          />
          <Button
            variant="primary"
            disabled={!report?.rows.length}
            onClick={() => {
              if (report) saveCsv(title, monthCsv(report, user.demo, batches));
            }}
          >
            <Download size={16} />
            全場 CSV
          </Button>
        </ExportTools>
      </div>
      <ReportScope
        label="月結條件"
        site={sites[site]}
        period={month || "選擇月份"}
        detail={conditions ? "明細篩選 · " + conditions : asOf || "全部池期"}
        retry={report && query.error ? () => void query.refetch() : undefined}
      >
        <div className="toolbar month-toolbar">
          <Field label="月結月份">
            <input
              type="month"
              value={month}
              min="1900-01"
              max={currentMonth()}
              onChange={(e) => setMonth(e.target.value)}
            />
          </Field>
          <Field label="池期篩選">
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">全部池期</option>
              {Object.entries(statuses).map(([id, label]) => (
                <option value={id} key={id}>
                  {label}
                </option>
              ))}
              <option value="gap">投料有缺漏</option>
            </select>
          </Field>
          <SearchBox value={search} onChange={setSearch} placeholder="搜尋池號、區域或批次" />
          {(filter || search) && (
            <Button variant="ghost" size="sm" onClick={clear}>
              清除篩選
            </Button>
          )}
        </div>
      </ReportScope>
      <div className="stack month-content">
        {selected && (
          <Link
            className="month-to-notes"
            to="/journal"
            onClick={() => {
              const pond = board.ponds.find(
                (p) => p.site === site && p.code === search.trim(),
              )?.code;
              write("diaryMonth/" + site, month);
              write("diaryPond/" + site, pond ?? "");
              write("diaryView/" + site, "month");
            }}
          >
            查看月記
            <ArrowUpRight size={15} />
          </Link>
        )}
        {!selected ? (
          <div className="panel">
            <Empty title="請選擇已開始的月份" />
          </div>
        ) : !report ? (
          query.error ? (
            <Problem error={query.error} retry={() => void query.refetch()} />
          ) : (
            <Loading label="載入全場月結" />
          )
        ) : (
          <>
            {!report.rows.length ? (
              <div className="panel">
                <Empty title="本月沒有開養或封存池期" detail="可切換月份或場別查看其他資料。" />
              </div>
            ) : (
              <>
                <Summary rows={report.rows} />
                <section className="panel">
                  <div className="section-head wrap">
                    <div className="month-title">
                      <h2>池期明細</h2>
                      <span className="fine">
                        {rows.length} / {report.rows.length} 期 · 同池重開分列
                      </span>
                    </div>
                    <div className="month-tabs">
                      <Segments name="月結項目" value={view} items={views} choose={setView} />
                    </div>
                  </div>
                  {rows.length ? (
                    <MonthTable rows={rows} view={view} month={report.month} batches={batches} />
                  ) : (
                    <Empty title="沒有符合篩選的池期" detail="請調整池期篩選或搜尋內容。" />
                  )}
                  <p className="month-foot">
                    {notes[view]} 選擇池號可查看該期報表。
                    {conditions && <span className="month-asof">{asOf}</span>}
                  </p>
                </section>
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}

function Summary({ rows }: { rows: MonthRow[] }) {
  const totals = allPonds(rows);
  return (
    <dl className="panel month-stats" aria-label="全場統計">
      <div>
        <dt>全場池位</dt>
        <dd>
          <strong>{totals.ponds}</strong> 池 · {rows.length} 期
        </dd>
      </div>
      <div>
        <dt>期末帳列</dt>
        <dd>
          <strong>{fmt(totals.closing)}</strong> 尾
        </dd>
      </div>
      <div>
        <dt>已知實投重量</dt>
        <dd>
          <strong>{fmt(totals.feed, 3)}</strong> g
        </dd>
      </div>
      <div>
        <dt>間捕與收成</dt>
        <dd>
          <strong>{fmt(totals.harvested)}</strong> 尾
        </dd>
      </div>
      <div>
        <dt>本月已封存</dt>
        <dd>
          <strong>{totals.archived}</strong> 期
        </dd>
      </div>
    </dl>
  );
}
