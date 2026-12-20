import { RangeTrend } from "@/components/RangeTrend";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { Selector, type TrendSeries } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState, useWorkspaceWriter } from "@/app/state";
import { useCompact } from "@/hooks/useCompact";
import { useJump } from "@/hooks/useJump";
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

interface Props {
  pond: Pond;
  ponds: Pond[];
  row?: PondAnalysis;
  date: string;
}

export function PondTrends({ pond, ponds, row, date }: Props) {
  const { select } = useApp();
  const [chart, choose] = useWorkspaceState<Chart>("analysisChart/" + pond.site, "weight");
  const jump = useJump();
  const write = useWorkspaceWriter();
  return (
    <div className="analysis-split pond-trends">
      <div>
        <div className="analysis-scope">
          <Selector
            value={pond.code}
            aria-label="育成池"
            onValueChange={(code) => select(pond.site, code)}
          >
            {ponds.map((p) => (
              <option key={p.code} value={p.code}>
                {p.code} · {p.zone}
              </option>
            ))}
          </Selector>
          <Selector
            aria-label="趨勢指標"
            value={chart}
            onValueChange={(choice) => choose(choice as Chart)}
          >
            {Object.entries(metrics).map(([id, { label }]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </Selector>
        </div>
        <PondPlot pond={pond} chart={chart} />
      </div>
      <div className="pond-details">
        <div className="analysis-links">
          <Link
            to="/notes"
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
        {row && <PondDetails row={row} />}
      </div>
    </div>
  );
}

function latestReading(series: readonly TrendSeries[]) {
  let latest: { date: string; value: number; label: string } | undefined;
  for (const line of series) {
    for (const point of line.points) {
      if (point.value !== null && (!latest || point.date > latest.date)) {
        latest = { date: point.date, value: point.value, label: line.name };
      }
    }
  }
  return latest;
}

function PondPlot({ pond, chart }: { pond: Pond; chart: Chart }) {
  const { board, queries } = useApp();
  const compact = useCompact();
  const { data, error, refetch } = useQuery(queries.pond(pond.site, pond.code));
  if (!data) return error ? <Problem error={error} retry={() => void refetch()} /> : <Loading />;
  const m = data.metrics;
  const series =
    chart === "weight"
      ? growthSeries(board, m.growth)
      : chart === "feed"
        ? feedingSeries(m.feeding)
        : measurementSeries(data.water, chart);
  const precision = chart === "tan" || chart === "nitrite" ? 5 : 3;
  const metric = metrics[chart];
  const latest = latestReading(series);
  if (!latest) return <Empty title={"本期沒有" + metric.label + "資料"} />;
  return (
    <div className="analysis-plot">
      <RangeTrend
        summary={(_, visible) => {
          const point = latestReading(visible);
          if (!point) return null;
          return (
            <>
              {point.label !== metric.label && <p>{point.label}</p>}
              {visible.length > 1 && (
                <div className="trend-value">
                  <strong>{fmt(point.value, precision)}</strong>
                  <span>{metric.unit}</span>
                  <time dateTime={point.date}>{shortDate(point.date)}</time>
                </div>
              )}
            </>
          );
        }}
        key={pond.code + chart}
        series={series}
        height={compact ? 200 : 310}
        decimals={precision}
        label={metric.label + "趨勢"}
        unit={metric.unit}
        readout
      />
    </div>
  );
}

function PondDetails({ row }: { row: PondAnalysis }) {
  const uses = usageByItem(row.usage ?? []);
  return (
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
  );
}
