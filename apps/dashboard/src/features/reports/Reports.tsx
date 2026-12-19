import { WorkbookButton } from "@/components/WorkbookButton";
import { reportSheets } from "./exports";
import { growthSeries } from "@/lib/growth";
import { useNavigate } from "@tanstack/react-router";
import { CalendarRange } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, ChevronRight, Download, FileJson, Printer } from "lucide-react";
import { Button, Field, Trend } from "@ui";
import type { Board, Metrics, Reading } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { useJump } from "@/hooks/useJump";
import { fmt, getBatch, sexNames, sites, statusNames } from "@/lib/farm";
import { currentMonth, shortDate } from "@/lib/time";
import { Segments, SitePicker } from "@/components/FarmControls";
import { Loading, Empty, Problem } from "@/components/States";
import { saveCsv, saveJson } from "@/lib/download";
import { EventLine } from "@/features/ledger/EventLine";
import "./reports.css";

const metrics = {
  weight: { label: "均重", unit: "g／尾" },
  feed: { label: "投料", unit: "g" },
  temperature: { label: "水溫", unit: "°C" },
  oxygen: { label: "溶氧", unit: "mg/L" },
  ph: { label: "pH", unit: "pH" },
  salinity: { label: "鹽度", unit: "ppt" },
};
type Chart = keyof typeof metrics;

export function Reports() {
  const { board, user, queries, site, select, selected: p } = useApp();
  const jump = useJump();
  const navigate = useNavigate();
  const [, setSiteMonth] = useWorkspaceState("siteMonth", currentMonth);
  const [month, setMonth] = useWorkspaceState("reportMonth", "");
  const [cycle, setCycle] = useWorkspaceState("reportCycle", "");
  const requested = cycle.startsWith(p.code + "/") ? cycle.slice(p.code.length + 1) : "";
  const query = useQuery(
    queries.pond(site, p.code, { cycle: requested || undefined, month: month || undefined }),
  );
  const detail = query.data;
  const current = detail?.cycles.find((c) => c.id === detail.current);
  const title =
    (user.demo ? "示範_" : "") +
    sites[site] +
    "_" +
    p.code +
    "_" +
    (current?.openedAt.slice(0, 10) ?? "空池") +
    "_" +
    (month || "整期");
  function changePeriod(value: string) {
    setCycle(value ? p.code + "/" + value : "");
  }
  return (
    <>
      <div className="page-head">
        <div>
          <h1>池期報表</h1>
          <p>
            {sites[site]} · {p.code}　{month || "整期"}　
            {current
              ? current.openedAt.slice(0, 10) + " 至 " + (current.closedAt?.slice(0, 10) ?? "目前")
              : ""}
          </p>
        </div>
        <div className="actions no-print">
          <Button
            onClick={() => {
              if (month) setSiteMonth(month);
              void navigate({ to: "/month" });
            }}
          >
            <CalendarRange size={16} />
            全場月結
          </Button>
          <Button disabled={!current} onClick={() => window.print()}>
            <Printer size={16} />
            列印
          </Button>
          <Button
            disabled={!current}
            onClick={() =>
              saveJson(title, {
                site,
                pond: p.code,
                period: current,
                month,
                metrics: detail?.metrics,
                water: detail?.water,
                generatedAt: new Date().toISOString(),
                demo: user.demo,
              })
            }
          >
            <FileJson size={16} />
            JSON
          </Button>
          <WorkbookButton
            name={title}
            disabled={!current}
            sheets={() => (detail ? reportSheets(detail, board, p, month, user.demo) : [])}
          />
          <Button
            variant="primary"
            disabled={!current}
            onClick={() => {
              if (detail)
                saveCsv(
                  title,
                  reportSheets(detail, board, p, month, user.demo).flatMap((s) => [...s.rows, []]),
                );
            }}
          >
            <Download size={16} />
            下載 CSV
          </Button>
        </div>
      </div>
      <section className="panel refiner toolbar inset no-print">
        <SitePicker onSwitch={() => setCycle("")} />
        <Field label="池缸">
          <select
            value={p.code}
            onChange={(e) => {
              select(site, e.target.value);
              setCycle("");
            }}
          >
            {board.ponds
              .filter((x) => x.site === site)
              .map((x) => (
                <option key={x.code} value={x.code}>
                  {x.code} · {statusNames[x.status]}
                </option>
              ))}
          </select>
        </Field>
        <Field label="養殖期" className="grow">
          <select value={requested} onChange={(e) => changePeriod(e.target.value)}>
            <option value="">{p.cycleId ? "目前池期" : "目前空池"}</option>
            {detail?.cycles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.openedAt.slice(0, 10)} 至 {c.closedAt?.slice(0, 10) ?? "目前"}
                {c.closedAt ? " · 已封存" : ""}
              </option>
            ))}
          </select>
        </Field>
        <Field label="報表月份">
          <input
            type="month"
            max={currentMonth()}
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
        </Field>
        <Button variant={month ? "secondary" : "ghost"} onClick={() => setMonth("")}>
          整期
        </Button>
      </section>
      {query.error ? (
        <Problem error={query.error} retry={() => void query.refetch()} />
      ) : !detail ? (
        <Loading />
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
        <div className="stack">
          {current.closedAt && (
            <div className="hint">
              已於 {current.closedAt.slice(0, 10)} 清池封存 · {current.reason}
            </div>
          )}
          <Summary m={detail.metrics} />
          <ReportTrends m={detail.metrics} water={detail.water} board={board} />
          <section className="panel">
            <div className="section-head wrap">
              <h2>秤重明細</h2>
              <button
                type="button"
                className="inline-link"
                onClick={() =>
                  jump.records({ site, pond: p.code, cycle: current.id, kind: "sample" })
                }
              >
                查閱原始登記 <ArrowUpRight size={15} />
              </button>
            </div>
            {detail.metrics.growth.length ? (
              <div className="scroll-table">
                <table>
                  <thead>
                    <tr>
                      {[
                        "日期",
                        "範圍",
                        "均重 g／尾",
                        "日增重 g／日",
                        "推估存量",
                        "前次秤重",
                        "期間異動",
                      ].map((v) => (
                        <th key={v}>{v}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {detail.metrics.growth.toReversed().map((g) => (
                      <tr key={g.id}>
                        <td>
                          <button
                            type="button"
                            className="inline-link"
                            title="查閱當日秤重"
                            onClick={() =>
                              jump.records({
                                site,
                                pond: p.code,
                                cycle: current.id,
                                kind: "sample",
                                from: g.date,
                                to: g.date,
                              })
                            }
                          >
                            {g.date}
                          </button>
                        </td>
                        <td>
                          {getBatch(board, g.batchId)?.name ?? "整池"} · {sexNames[g.sex]}
                        </td>
                        <td>{fmt(g.weightG, 3)}</td>
                        <td>{fmt(g.adg, 3)}</td>
                        <td>{fmt(g.estimatedCount)}</td>
                        <td>{g.previousDate ?? "—"}</td>
                        <td>
                          {g.stockChanged ? <span className="chip todo">有尾數異動</span> : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="此期間沒有秤重紀錄" />
            )}
          </section>
          <section className="panel no-print inset">
            <div className="split">
              <h2>本期作業</h2>
              <button
                type="button"
                className="inline-link"
                onClick={() =>
                  jump.records({
                    site,
                    pond: p.code,
                    cycle: current.id,
                    ...(month
                      ? {
                          from: month + "-01",
                          to: new Date(
                            Date.UTC(Number(month.slice(0, 4)), Number(month.slice(-2)), 0),
                          )
                            .toISOString()
                            .slice(0, 10),
                        }
                      : {}),
                  })
                }
              >
                所有紀錄 <ChevronRight size={15} />
              </button>
            </div>
            {detail.recent.slice(0, 6).map((e) => (
              <EventLine event={e} key={e.id} />
            ))}
            {!detail.recent.length && <Empty title="此期間沒有作業紀錄" />}
          </section>
        </div>
      )}
    </>
  );
}

function Summary({ m }: { m: Metrics }) {
  return (
    <section className="panel">
      <dl className="report-stats">
        {[
          ["最近均重", fmt(m.latestWeightG, 3), "g／尾", m.sampleDays + " 天秤重"],
          ["最近日增重", fmt(m.latestAdg, 3), "g／日", "同範圍兩次秤重"],
          ["推估尾數", fmt(m.estimatedCount), "尾", m.estimateDate ?? "未推估"],
          ["實投重量", fmt(m.offeredG), "g", "已記 " + m.recordedDays + " 天"],
          [
            "飼料轉換率",
            fmt(m.fcr, 3),
            "",
            m.fcr !== undefined ? "缺 " + m.fcrMissingDays + " 天投料" : "月報 FCR",
          ],
        ].map(([name, value, unit, sub]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              <strong>{value}</strong> {unit}
            </dd>
            <dd>{sub}</dd>
          </div>
        ))}
      </dl>
      <div className="formula-note">
        <span>
          {m.fcrReason ||
            (m.fcrEnd && m.fcrStart
              ? "FCR 投料區間自 " +
                shortDate(m.fcrStart) +
                " 次日起，至 " +
                shortDate(m.fcrEnd) +
                " 止。"
              : "選擇報表月份可檢視 FCR。")}
        </span>
        {m.missingOffers > 0 && <span>有 {m.missingOffers} 項未填實投。</span>}
        {m.otherUnits && <span>非重量單位另計，未納入克數。</span>}
        {m.fcrMissingDays > 0 && <span>投料日有缺漏，FCR 僅反映已登記量。</span>}
      </div>
    </section>
  );
}
function ReportTrends({ m, water, board }: { m: Metrics; water: Reading[]; board: Board }) {
  const [chart, setChart] = useWorkspaceState<Chart>("reportChart", "weight");
  const series =
    chart === "weight"
      ? growthSeries(board, m.growth)
      : chart === "feed"
        ? [
            {
              name: "實投重量",
              points: m.feeding.map((x) => ({
                date: x.date,
                value: x.offeredG ?? null,
                note: x.stopped ? "停餌" : undefined,
              })),
            },
          ]
        : [
            {
              name: metrics[chart].label,
              points: water.map((x) => ({ date: x.at, value: x.data[chart] ?? null })),
            },
          ];
  return (
    <section className="panel">
      <div className="section-head wrap">
        <h2>養殖趨勢</h2>
        <div className="chart-controls">
          <Segments
            name="報表趨勢"
            value={chart}
            choose={setChart}
            items={(Object.keys(metrics) as Chart[]).map((k) => ({
              value: k,
              label: metrics[k].label,
            }))}
          />
        </div>
      </div>
      <div className="inset">
        {series.some((s) => s.points.some((x) => x.value !== null)) ? (
          <Trend
            series={series}
            height={236}
            label={"池期" + metrics[chart].label}
            unit={metrics[chart].unit}
          />
        ) : (
          <Empty title={"本期沒有" + metrics[chart].label + "資料"} />
        )}
      </div>
    </section>
  );
}
