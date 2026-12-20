import { DateBrush } from "./DateBrush";
import { CalendarRange, ChevronDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { DatePicker, Reveal, Segments, Trend, type TrendProps } from "@ui";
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
  const [open, toggle] = useState(false);
  const id = useId();
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  const period =
    start.replaceAll("-", "/") +
    (start === end ? "" : " – " + end.slice(sameYear ? 5 : 0).replaceAll("-", "/"));
  const options = [0, ...presets].map((n) => ({
    value: String(n),
    label: n ? n + " 天" : "全期",
    target: n ? recent(full, n) : full,
  }));
  const match = options.find((o) => o.target.start === start && o.target.end === end);
  return (
    <>
      <div className="plot-window">
        <div className="plot-summary">
          {full.start === full.end ? (
            <span>僅有 {period} 的紀錄</span>
          ) : (
            <button
              type="button"
              className="plot-toggle"
              aria-label={"選擇圖表區間 " + period}
              aria-expanded={open}
              aria-controls={open ? id : undefined}
              onClick={() => toggle(!open)}
            >
              <CalendarRange size={16} />
              <span>{period}</span>
              <ChevronDown size={14} />
            </button>
          )}
          <output>
            {match?.value === "0" && start !== end && <span>全期 · </span>}
            {count} 筆
          </output>
        </div>
        <Reveal open={open} id={id} className="plot-reveal">
          <div className="plot-dates">
            <div>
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

            {presets.length > 0 && (
              <Segments
                indicator="capsule"
                name="快捷區間"
                items={options}
                value={match?.value ?? ""}
                choose={(v) => set(options.find((o) => o.value === v)!.target)}
              />
            )}
          </div>
          {presets.length > 0 && <DateBrush full={full} range={range} set={set} />}
          <div className="plot-extent">
            <span>{full.start}</span>
            <span>資料範圍</span>
            <span>{full.end}</span>
          </div>
        </Reveal>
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
