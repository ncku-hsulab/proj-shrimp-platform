import { DateBrush } from "./DateBrush";
import { useState, type ReactNode } from "react";
import { DatePicker, Selector, Trend, type TrendProps } from "@ui";
import { extent, recent, within, type WindowDays } from "./trendWindow";
import "./range-trend.css";

type Props = TrendProps & {
  summary?: (range: WindowDays, series: TrendProps["series"]) => ReactNode;
};

export function RangeTrend(props: Props) {
  const full = extent(props.series.flatMap((line) => line.points.map((point) => point.date)));
  if (!full.start) return <Trend {...props} />;
  return <WindowPlot key={[props.label, full.start, full.end].join("/")} {...props} full={full} />;
}

function WindowPlot({ full, summary, series, ...props }: Props & { full: WindowDays }) {
  const [range, set] = useState(full);
  const { start, end } = range;
  const selected = within(series, range);
  const count = selected.reduce(
    (n, line) => n + line.points.filter((p) => p.value !== null).length,
    0,
  );
  const presets = [7, 30, 90, 365].filter((n) => recent(full, n).start > full.start);
  const options = [0, ...presets].map((n) => ({
    value: String(n),
    label: n ? n + " 天" : "全期",
    target: n ? recent(full, n) : full,
  }));
  const match = options.find((o) => o.target.start === start && o.target.end === end);
  return (
    <>
      <div className="plot-window">
        <div className="plot-inline">
          {full.start === full.end ? (
            <span>僅有 {start.replaceAll("-", "/")} 的紀錄</span>
          ) : (
            <>
              <div className="plot-period">
                <DatePicker
                  compact
                  aria-label="圖表起日"
                  value={start}
                  min={full.start}
                  max={end}
                  clearable={false}
                  onValueChange={(start) => set({ ...range, start })}
                />
                <span>至</span>
                <DatePicker
                  compact
                  aria-label="圖表迄日"
                  value={end}
                  min={start}
                  max={full.end}
                  clearable={false}
                  onValueChange={(end) => set({ ...range, end })}
                />
              </div>
              <DateBrush full={full} range={range} set={set} />
              <Selector
                aria-label="快捷區間"
                value={match?.value ?? ""}
                onValueChange={(v) => set(options.find((o) => o.value === v)!.target)}
              >
                <option value="" disabled hidden>
                  自訂
                </option>
                {options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Selector>
            </>
          )}
          <output>{count} 筆</output>
        </div>
      </div>
      {summary?.(range, selected)}
      {count ? (
        <Trend {...props} series={selected} />
      ) : (
        <div className="plot-empty" style={{ minHeight: props.height }}>
          區間內無量測紀錄
          <button className="inline-link" onClick={() => set(full)}>
            返回全期
          </button>
        </div>
      )}
    </>
  );
}
