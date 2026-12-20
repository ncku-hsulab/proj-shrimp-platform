import { Link } from "@tanstack/react-router";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import type { Cycle, Detail, Pond } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceWriter } from "@/app/state";
import { Empty } from "@/components/States";
import { EventLine } from "@/features/ledger/EventLine";
import { useJump } from "@/hooks/useJump";
import { fmt, getBatch, sexNames } from "@/lib/farm";
import { formatTime } from "@/lib/time";
import { calendarDates } from "./calendar";
import { checkBasis, residual, weightBasis } from "./fieldNotes";
import "./fieldNotes.css";

type Props = { detail: Detail; pond: Pond; cycle: Cycle };

// The record browser filters by calendar dates, with an inclusive final day.
function recordScope({ pond, cycle, detail }: Props) {
  const { month } = detail.metrics;
  return {
    site: pond.site,
    pond: pond.code,
    cycle: cycle.id,
    ...(month && { from: month + "-01", to: calendarDates(month).dates.at(-1) }),
  };
}

export function WeightReport(props: Props) {
  const { detail } = props;
  const { individualMonths } = detail;
  const { board } = useApp();
  const jump = useJump();
  const scope = recordScope(props);
  return (
    <>
      {!!individualMonths?.length && (
        <section className="report-field" aria-label="逐尾秤重月統計">
          <h2>逐尾秤重月統計</h2>
          <p>{weightBasis}</p>
          <ul>
            {individualMonths.map((m) => (
              <li key={m.month} className="individual-month">
                <span>
                  <b>{m.month}</b>
                  <small>
                    {m.firstDate === m.lastDate
                      ? m.firstDate.slice(5)
                      : m.firstDate.slice(5) + " 至 " + m.lastDate.slice(5)}
                  </small>
                </span>
                <span>
                  實秤 {m.individuals} 尾
                  <small>
                    {m.readings} 筆 · 複秤 {m.readings - m.individuals} 筆
                  </small>
                </span>
                <span>
                  <strong>{fmt(m.meanWeightG, 3)}</strong> g／尾
                  <small>
                    {m.individuals === 1
                      ? "1 尾實測"
                      : fmt(m.minWeightG, 3) + " – " + fmt(m.maxWeightG, 3) + " g"}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="panel report-samples">
        <div className="section-head wrap">
          <h2>秤重明細</h2>
          <button
            type="button"
            className="inline-link no-print"
            onClick={() => jump.records({ ...scope, kind: "sample" })}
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
                            ...scope,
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
                    <td>
                      <span className="sample-label" aria-hidden>
                        推估{" "}
                      </span>
                      {fmt(g.estimatedCount)}
                      <span className="sample-label" aria-hidden>
                        {g.estimatedCount !== undefined && " 尾"}
                      </span>
                    </td>
                    <td>
                      <span className="sample-label" aria-hidden>
                        前次{" "}
                      </span>
                      {g.previousDate ? (
                        <time dateTime={g.previousDate}>
                          {g.date.slice(0, 4) === g.previousDate.slice(0, 4) ? (
                            <>
                              <span className="sample-year">{g.previousDate.slice(0, 5)}</span>
                              {g.previousDate.slice(5)}
                            </>
                          ) : (
                            g.previousDate
                          )}
                        </time>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{g.stockChanged ? <span className="chip todo">有尾數異動</span> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="此期間沒有群體抽樣紀錄" />
        )}
      </section>
    </>
  );
}

export function WorkReport(props: Props & { latest: string }) {
  const { detail, pond, latest } = props;
  const { checklists } = detail;
  const month = detail.metrics.month || latest;
  const write = useWorkspaceWriter();
  const jump = useJump();
  const scope = recordScope(props);
  return (
    <>
      <section className="report-work">
        <div className="section-head wrap">
          <h2>本期作業</h2>
          <div className="actions no-print">
            <Link
              to="/notes"
              className="inline-link"
              onClick={() => {
                write("diaryMonth/" + pond.site, month);
                write("diaryPond/" + pond.site, pond.code);
                write("diaryView/" + pond.site, "month");
              }}
            >
              查看月記 <ArrowUpRight size={15} aria-hidden />
            </Link>
            <button type="button" className="inline-link" onClick={() => jump.records(scope)}>
              所有紀錄 <ChevronRight size={15} aria-hidden />
            </button>
          </div>
        </div>
        {detail.recent.slice(0, 6).map((e) => (
          <EventLine compact event={e} key={e.id} />
        ))}
        {!detail.recent.length && <Empty title="此期間沒有作業紀錄" />}
      </section>
      {!!checklists?.length && (
        <section
          className="report-field"
          aria-label={checklists.every((r) => r.paperId) ? "巡檢紙單" : "肥育巡檢"}
        >
          <h2>{checklists.every((r) => r.paperId) ? "巡檢紙單" : "肥育巡檢"}</h2>
          <p>{checkBasis}</p>
          <ul>
            {checklists.map(({ id, at, paperId, reading: r }) => (
              <li key={id} className="check-reading">
                <div>
                  <time dateTime={at}>
                    {at.slice(0, 4)}/{formatTime(at)}
                  </time>
                  <button
                    type="button"
                    className="inline-link"
                    onClick={() => jump.records({ ...scope, search: paperId || id })}
                  >
                    {paperId
                      ? paperId.slice(0, 8).toUpperCase() + " · 第 " + (r.index + 1) + " 列"
                      : "手動登記"}{" "}
                    <ArrowUpRight size={14} />
                  </button>
                </div>
                <dl>
                  {[
                    ["在池", r.count],
                    ["母蝦", r.femaleCount],
                    ["公蝦", r.maleCount],
                    ["脫殼", r.molts],
                    ["死亡觀察", r.deaths],
                    ["殘餌 M", residual(r.residualM)],
                    ["殘餌 K", residual(r.residualK)],
                  ].map(([name, value]) => (
                    <div key={name}>
                      <dt>{name}</dt>
                      <dd>{value ?? "—"}</dd>
                    </div>
                  ))}
                </dl>
                {r.note && <p>{r.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
