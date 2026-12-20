import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { Segments, Trend } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState, useWorkspaceWriter } from "@/app/state";
import { useJump } from "@/hooks/useJump";
import { inStage } from "@/lib/workflow";
import { fmt } from "@/lib/farm";
import { shortDate } from "@/lib/time";
import { growthSeries } from "@/lib/growth";
import {
  metrics,
  feedingSeries,
  measurementSeries,
  type Chart,
} from "@/features/reports/reportSeries";
import { Empty, Loading, Problem } from "@/components/States";
import type { Pond, PondAnalysis } from "@/api/types";
import { usageByItem } from "./forecast";
import { Week } from "./Week";
import { Orders } from "./Orders";
import "./analysis.css";

const views = [
  { value: "week", label: "七日巡池" },
  { value: "trends", label: "池況趨勢" },
  { value: "order", label: "進貨試算" },
] as const;
type View = (typeof views)[number]["value"];
export function Analysis() {
  const { board, site, selected, select, queries } = useApp();
  const [view, show] = useWorkspaceState<View>("analysisView/" + site, "week");
  const { data, error, refetch } = useQuery(queries.analysis(site));
  const all = board.ponds.filter((p) => inStage(p, site, "grow") && p.status === "active");
  const current = all.find((p) => selected.code === p.code) ?? all[0];
  const byCode = new Map(all.map((p) => [p.code, p]));
  const rows = data?.ponds.filter((p) => byCode.get(p.pond)?.cycleId === p.cycleId) ?? [];
  const date = data?.asOf.slice(0, 10) ?? "";
  const overview = {
    ponds: rows,
    date,
    choose: (code: string) => {
      select(site, code);
      show("trends");
      window.scrollTo({ top: 0 });
    },
  };
  return (
    <div className="analysis">
      <div className="page-head compact-heading">
        <h1>育成分析</h1>
        {date && <time dateTime={date}>{date.replaceAll("-", " / ")}</time>}
      </div>
      <div className="analysis-toolbar">
        <Segments name="分析檢視" items={views} value={view} choose={show} />
      </div>
      {!current ? (
        <Empty title="本場沒有進行中的育成池期" />
      ) : error ? (
        <Problem error={error} retry={() => void refetch()} />
      ) : !data ? (
        <Loading />
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          <motion.section
            key={site + view}
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -3 }}
            transition={{ duration: 0.14 }}
          >
            {view === "week" ? (
              <Week {...overview} />
            ) : view === "order" ? (
              <Orders {...overview} />
            ) : (
              <>
                <div className="analysis-scope">
                  <select
                    value={current.code}
                    aria-label="育成池"
                    onChange={(e) => select(site, e.target.value)}
                  >
                    {all.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.code} · {p.zone}
                      </option>
                    ))}
                  </select>
                  <SelectChart pond={current} />
                </div>
                <Interval
                  key={site + current.code}
                  pond={current}
                  row={rows.find((r) => r.pond === current.code)}
                  date={date}
                />
              </>
            )}
          </motion.section>
        </AnimatePresence>
      )}
    </div>
  );
}
function useChart(pond: Pond) {
  return useWorkspaceState<Chart>("analysisChart/" + pond.site, "weight");
}
function SelectChart({ pond }: { pond: Pond }) {
  const [chart, choose] = useChart(pond);
  return (
    <select aria-label="趨勢指標" value={chart} onChange={(e) => choose(e.target.value as Chart)}>
      {Object.entries(metrics).map(([id, { label }]) => (
        <option key={id} value={id}>
          {label}
        </option>
      ))}
    </select>
  );
}

function Interval({ pond, row, date }: { pond: Pond; row?: PondAnalysis; date: string }) {
  const { board, queries } = useApp();
  const { data, error, refetch } = useQuery(queries.pond(pond.site, pond.code));
  const jump = useJump();
  const write = useWorkspaceWriter();
  const [chart] = useChart(pond);
  if (!data) return error ? <Problem error={error} retry={() => void refetch()} /> : <Loading />;
  const m = data.metrics;
  const series =
    chart === "weight"
      ? growthSeries(board, m.growth)
      : chart === "feed"
        ? feedingSeries(m.feeding)
        : measurementSeries(data.water, chart);
  const uses = usageByItem(row?.usage ?? []);
  const latest = series
    .flatMap((s) => s.points)
    .filter((v) => v.value !== null)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const precision = chart === "tan" || chart === "nitrite" ? 5 : 3;
  return (
    <>
      <div className="analysis-value">
        <span>
          {fmt(latest?.value ?? undefined, precision)} <small>{metrics[chart].unit}</small>
        </span>
        <time>{latest && shortDate(latest.date)}</time>
      </div>
      {latest ? (
        <Trend
          series={series}
          height={246}
          decimals={precision}
          label={metrics[chart].label + "趨勢"}
          unit={metrics[chart].unit}
        />
      ) : (
        <Empty title={"本期沒有" + metrics[chart].label + "資料"} />
      )}
      <div className="analysis-links">
        <Link
          to="/journal"
          onClick={() => {
            write("diaryPond/" + pond.site, pond.code);
            write("diaryMonth/" + pond.site, date.slice(0, 7));
          }}
        >
          本池月記
          <ArrowUpRight size={15} />
        </Link>
        <button type="button" onClick={() => jump.report(pond, pond.cycleId)}>
          池期報表
          <ArrowUpRight size={15} />
        </button>
      </div>
      {row && (
        <>
          <h2>最近量測</h2>
          <dl className="weekly-dates">
            {[
              ["例行巡池", row.routineAt],
              ["複測", row.retestAt],
              ["總生菌", row.tbcAt],
              ["弧菌", row.vibrioAt],
            ].map(([name, at]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{at ? shortDate(at) : "—"}</dd>
              </div>
            ))}
          </dl>
          <h2>近七天投餵與添加</h2>
          {uses.length ? (
            uses.map((u) => (
              <div className="analysis-detail" key={JSON.stringify([u.additive, u.code, u.unit])}>
                <span>
                  <b>{u.code}</b>
                  <small>
                    {u.additive ? "添加" : "投餵"} · {u.days.size} 天
                  </small>
                </span>
                <span>
                  {fmt(u.amount, 4)} {u.unit}
                </span>
              </div>
            ))
          ) : (
            <p className="fine">尚無實際用量</p>
          )}
        </>
      )}
    </>
  );
}
