import { useId, useMemo } from "react";
import { Curves, Legend } from "./trend/Curves";
import { prepare, type TrendSeries } from "./trend/data";
import { describe, readoutTime } from "./trend/labels";
import { usePlot, type PlotOptions } from "./trend/usePlot";
import "./trend.css";

export type { TrendPoint, TrendSeries } from "./trend/data";

export interface TrendProps {
  series: readonly TrendSeries[];
  unit: string;
  label: string;
  height?: number;
  decimals?: number;
  /** One series can report into the heading instead of covering the plot. */
  readout?: boolean;
  onOpen?: () => void;
}

function Chart(props: PlotOptions & { unit: string; label: string }) {
  const { data, unit, label, height, decimals, readout, onOpen } = props;
  const instructions = useId();
  const { host, axes, index, scrubbing, pointer, slider } = usePlot(props);
  const { width } = axes;
  const frame = data.frames[index];
  const { rows, title, summary, chosen } = useMemo(
    () => describe(data, frame, unit, decimals),
    [data, frame, unit, decimals],
  );
  const hasNotes = useMemo(
    () => readout && data.lines[0].readings.some((r) => r.note),
    [readout, data],
  );
  const x = axes.x(frame.time);
  const tipRight = x < width / 2;
  const tooltipSpace = Math.min(240, (tipRight ? width - x : x) - 12);
  return (
    <>
      {readout && (
        <div className="trend-value" data-cursor={scrubbing || undefined}>
          {chosen.value == null ? (
            <strong>缺測</strong>
          ) : (
            <>
              <strong>
                {chosen.value.toLocaleString("zh-TW", { maximumFractionDigits: decimals })}
              </strong>
              <span>{unit}</span>
            </>
          )}
          <time dateTime={new Date(frame.time).toISOString()} title={title}>
            {readoutTime(data.frames, index)}
          </time>
        </div>
      )}
      <div className="trend-plot" ref={host} style={{ height }} {...pointer}>
        <span id={instructions} hidden>
          方向鍵逐筆瀏覽，Home 和 End 移到首末筆，Esc 收起提示{onOpen && "，Enter 開啟池期報表"}
        </span>
        <input
          type="range"
          aria-label={label}
          aria-valuetext={summary}
          aria-describedby={instructions}
          {...slider}
        />
        <svg aria-hidden="true" width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
          <Curves data={data} axes={axes} />
          {(readout || scrubbing) && (
            <g>
              {scrubbing && (
                <line className="trend-cursor" x1={x} x2={x} y1={axes.top} y2={axes.bottom} />
              )}
              {rows.map(({ color, value }, i) =>
                value == null ? null : (
                  <g key={i} transform={`translate(${x} ${axes.y(value)})`}>
                    <circle r="5" fill={color} stroke="var(--plot-paper)" strokeWidth="2" />
                  </g>
                ),
              )}
            </g>
          )}
        </svg>
        {scrubbing && (!readout || rows.length > 1) && (
          <div
            aria-hidden="true"
            className="trend-tip"
            data-compact={tooltipSpace < 175 || undefined}
            style={{
              maxWidth: tooltipSpace,
              [tipRight ? "left" : "right"]: (tipRight ? x : width - x) + 12,
            }}
          >
            <strong>{title}</strong>
            {rows.map(({ name, color, note, text }, i) => (
              <div key={i} className="trend-reading">
                <i style={{ backgroundColor: color }} />
                <span>{name}</span>
                <b>{text}</b>
                {note && <small>{note}</small>}
              </div>
            ))}
          </div>
        )}
      </div>
      {hasNotes && <small className="trend-footnote">{chosen.note}</small>}
    </>
  );
}

export function Trend({
  series,
  unit,
  label,
  height = 200,
  decimals = 1,
  readout = false,
  onOpen,
}: TrendProps) {
  const data = useMemo(() => prepare(series), [series]);
  const single = readout && series.length === 1;
  return (
    <div className="trend" data-readout={single || undefined}>
      {!single && <Legend data={data} unit={unit} />}
      {Number.isFinite(data.min) ? (
        <Chart
          data={data}
          unit={unit}
          label={label}
          height={Math.max(106, height)}
          decimals={Math.max(0, Math.min(12, Math.trunc(decimals)))}
          readout={single}
          onOpen={onOpen}
        />
      ) : (
        <div className="trend-empty" style={{ height }}>
          {label}尚無量測資料
        </div>
      )}
    </div>
  );
}
