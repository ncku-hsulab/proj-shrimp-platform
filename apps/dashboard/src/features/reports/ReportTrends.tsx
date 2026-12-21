import { RangeTrend } from "@/components/RangeTrend";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { ChevronRight } from "lucide-react";
import { Segments, Selector } from "@ui";
import type { Board, Metrics, Reading } from "@/api/types";
import { useWorkspaceState } from "@/app/state";
import { Empty } from "@/components/States";
import { fmt } from "@/lib/farm";
import { growthSeries } from "@/lib/growth";
import { shortDate } from "@/lib/time";
import { FcrBasis } from "./FcrBasis";
import {
  frequent,
  others,
  feedingSeries,
  measurementSeries,
  metrics,
  type Chart,
} from "./reportSeries";

type Props = {
  board: Board;
  m: Metrics;
  water: Reading[];
  latest: string;
  chooseMonth: (month: string) => void;
};

export function ReportTrends({ m, latest, chooseMonth, ...chart }: Props) {
  const showBasis = Boolean(m.fcrBasis || m.fcrReason);
  const conversion = useRef<HTMLDivElement>(null);
  // A collapsed native disclosure otherwise omits the calculation from the printed report.
  useEffect(() => {
    const details = conversion.current?.querySelector("details");
    if (!details) return;
    let restore = false;
    const prepare = () => {
      restore = !details.open;
      details.open = true;
    };
    const finish = () => {
      if (restore) details.open = false;
    };
    window.addEventListener("beforeprint", prepare);
    window.addEventListener("afterprint", finish);
    return () => {
      window.removeEventListener("beforeprint", prepare);
      window.removeEventListener("afterprint", finish);
    };
  }, [m.month, showBasis]);

  return (
    <>
      <Summary m={m} />
      <div className="cycle-conversion" ref={conversion}>
        <div className="formula-note">
          {m.month && m.fcrReason ? (
            <span>{m.fcrReason}</span>
          ) : m.fcrStart && m.fcrEnd ? (
            <span>
              投料 {shortDate(m.fcrStart)} 次日 – {shortDate(m.fcrEnd)}
            </span>
          ) : null}
          {m.missingOffers > 0 && <span>有 {m.missingOffers} 項未填實投。</span>}
          {m.otherUnits && <span>非重量單位另計，未納入克數。</span>}
          {m.fcrMissingDays > 0 && <span>投料日有缺漏，FCR 僅反映已登記量。</span>}
        </div>
        <FcrBasis metrics={m} />
      </div>
      <TrendChart m={m} latest={latest} chooseMonth={chooseMonth} {...chart} />
    </>
  );
}
function Summary({ m }: { m: Metrics }) {
  const stats = [
    ["最近均重", fmt(m.latestWeightG, 3), "g／尾", m.sampleDays + " 天秤重"],
    ["最近日增重", fmt(m.latestAdg, 3), "g／日", "同範圍兩次秤重"],
    ["推估尾數", fmt(m.estimatedCount), "尾", m.estimateDate ?? "未推估"],
    ["實投重量", fmt(m.offeredG), "g", "已記 " + m.recordedDays + " 天"],
  ];
  if (m.month) {
    const coverage = m.fcrMissingDays ? "缺 " + m.fcrMissingDays + " 天投料" : "投料完整";
    stats.push(["飼料轉換率", fmt(m.fcr, 3), "", m.fcr === undefined ? "月報 FCR" : coverage]);
  }
  return (
    <section className="panel report-summary">
      <dl className="report-stats" aria-label="池期統計" data-monthly={!!m.month}>
        {stats.map(([name, value, unit, sub]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              <strong>{value}</strong> {unit}
            </dd>
            <dd>{sub}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function subscribe(notify: () => void) {
  window.addEventListener("resize", notify);
  return () => window.removeEventListener("resize", notify);
}

function plotHeight() {
  const compact = window.innerWidth <= 640;
  const available = window.innerHeight - (compact ? 663 : 364);
  return Math.max(160, Math.min(292, available));
}

function TrendChart({ m, water, board, latest, chooseMonth }: Props) {
  const height = useSyncExternalStore(subscribe, plotHeight, () => 236);
  const [chart, setChart] = useWorkspaceState<Chart>("reportChart", "weight");
  const series =
    chart === "weight"
      ? growthSeries(board, m.growth)
      : chart === "feed"
        ? feedingSeries(m.feeding)
        : measurementSeries(water, chart);
  return (
    <section className="panel report-trends">
      <div className="section-head wrap">
        <div className="chart-title">
          <h2>養殖趨勢</h2>
          {!m.month && (
            <button
              type="button"
              className="inline-link no-print"
              onClick={() => chooseMonth(latest)}
            >
              查看 {latest} 的 FCR <ChevronRight size={15} aria-hidden />
            </button>
          )}
        </div>
        <div className="chart-controls">
          <Segments
            name="報表趨勢"
            value={chart}
            choose={setChart}
            items={frequent.map((k) => ({
              value: k,
              label: metrics[k].label,
            }))}
          />
          <Selector
            aria-label="其他水質指標"
            value={others.includes(chart) ? chart : ""}
            onValueChange={(nextChoice) => setChart(nextChoice as Chart)}
          >
            <option disabled value="">
              其他水質
            </option>
            {others.map((k) => (
              <option key={k} value={k}>
                {metrics[k].label}
              </option>
            ))}
          </Selector>
        </div>
      </div>
      <div className="inset">
        {series.some((s) => s.points.some((x) => x.value !== null)) ? (
          <RangeTrend
            series={series}
            height={height}
            decimals={chart === "tan" || chart === "nitrite" ? 5 : 3}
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
