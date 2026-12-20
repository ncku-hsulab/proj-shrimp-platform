import { ArchiveMonths } from "./ArchiveMonths";
import { ReportHeader } from "@/components/ReportHeader";
import { Link } from "@tanstack/react-router";
import { ExportTools } from "@/components/ExportTools";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileJson, ArrowUpRight } from "lucide-react";
import { DatePicker, Selector, Button } from "@ui";
import { MonthSummary } from "./MonthSummary";
import { useApp } from "@/app/context";
import { useWorkspaceState, useWorkspaceWriter } from "@/app/state";
import { SearchBox, Segments } from "@/components/FarmControls";
import { WorkbookButton } from "@/components/WorkbookButton";
import { Loading, Empty, Problem } from "@/components/States";
import { sites } from "@/lib/farm";
import { currentMonth } from "@/lib/time";
import { saveCsv, saveJson } from "@/lib/download";
import { ReportScope } from "@/features/reports/ReportScope";
import { reportData } from "@/features/reports/reportData";
import { MonthTable } from "./MonthTable";
import {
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
  const asOf = report ? "截至 " + report.asOf.slice(0, 16).replace("T", " ") : "";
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
  const hasRows = !!report?.rows.length;
  if (user.archive && selected && report && !hasRows)
    return <ArchiveMonths key={site} month={month} choose={setMonth} />;
  const count = rows.length + (conditions && report ? " / " + report.rows.length : "") + " 期";
  const controls = (
    <div className="month-controls">
      <ReportScope
        label="月結條件"
        site={
          <>
            <span className="sr-only">{sites[site]}</span>
            {hasRows ? "池期明細 " + count : "月結條件"}
          </>
        }
        period={month || "選擇月份"}
        detail={conditions ? "明細篩選 · " + conditions : asOf || "全部池期"}
        retry={report && query.error ? () => void query.refetch() : undefined}
      >
        <div className="toolbar month-toolbar">
          <DatePicker
            aria-label="月結月份"
            clearable={false}
            kind="month"
            value={month}
            min="1900-01"
            max={currentMonth()}
            onValueChange={(value) => {
              setMonth(value);
              window.scrollTo({ top: 0, behavior: "instant" });
            }}
          />
          <Selector aria-label="池期篩選" value={filter} onValueChange={setFilter}>
            <option value="">全部池期</option>
            {Object.entries(statuses).map(([id, label]) => (
              <option value={id} key={id}>
                {label}
              </option>
            ))}
            <option value="gap">投料有缺漏</option>
          </Selector>
          <div className="month-query">
            <SearchBox value={search} onChange={setSearch} placeholder="搜尋池號、區域或批次" />
            <Button
              disabled={!filter && !search}
              variant="ghost"
              aria-label="清除篩選"
              onClick={(e) => {
                if (e.detail === 0)
                  e.currentTarget.parentElement
                    ?.querySelector("input")
                    ?.focus({ preventScroll: true });
                clear();
              }}
            >
              清除
            </Button>
          </div>
        </div>
      </ReportScope>
      {hasRows && (
        <div className="month-span">
          <h2 className="sr-only">池期明細</h2>
          <span className="month-count" aria-live="polite">
            {count}
          </span>
        </div>
      )}
    </div>
  );
  return (
    <div className="month-content">
      <ReportHeader
        title="全場月結"
        tabs={
          <Segments
            indicator="capsule"
            name="月結項目"
            value={view}
            items={views}
            choose={setView}
          />
        }
        actions={
          <ExportTools
            extra={
              selected && (
                <Link
                  className="month-to-notes"
                  to="/notes"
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
                  <ArrowUpRight size={15} aria-hidden="true" />
                </Link>
              )
            }
          >
            <WorkbookButton
              name={title}
              disabled={!hasRows}
              sheets={() => (report ? monthSheets(report, user.demo, batches) : [])}
            />
            <Button
              variant="ghost"
              disabled={!report}
              onClick={() => {
                if (report) saveJson(title, monthJson(report, user.demo, batches));
              }}
            >
              <FileJson size={16} />
              全場 JSON
            </Button>
            <Button
              variant="ghost"
              disabled={!hasRows}
              onClick={() => {
                if (report) saveCsv(title, monthCsv(report, user.demo, batches));
              }}
            >
              <Download size={16} />
              全場 CSV
            </Button>
          </ExportTools>
        }
      >
        {sites[site]} · {asOf || month}
      </ReportHeader>
      {hasRows && report && <MonthSummary rows={report.rows} view={view} />}
      <div className="month-results" data-view={view} data-filtered={!!conditions || undefined}>
        <MonthTable
          rows={rows}
          view={view}
          month={report?.month ?? month}
          batches={batches}
          controls={controls}
          filter={filter}
          search={search}
        />
        {!selected ? (
          <Empty title="請選擇已開始的月份" />
        ) : !report ? (
          query.error ? (
            <Problem error={query.error} retry={() => void query.refetch()} />
          ) : (
            <Loading label="載入全場月結" />
          )
        ) : !hasRows ? (
          <Empty title="本月沒有開養或封存池期" detail="可切換月份或場別查看其他資料。" />
        ) : !rows.length ? (
          <Empty title="沒有符合篩選的池期" detail="請調整池期篩選或搜尋內容。" />
        ) : (
          <p className="month-foot">{notes[view]} 同池重開時分列不同池期。</p>
        )}
      </div>
    </div>
  );
}
