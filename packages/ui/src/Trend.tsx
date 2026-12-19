import { memo, useEffect, useId, useMemo, useRef, useState, type PointerEvent } from "react";
import "./trend.css";

export interface TrendPoint {
  date: string;
  value: number | null;
  note?: string;
}

export interface TrendSeries {
  name: string;
  color?: string;
  points: readonly TrendPoint[];
}

export interface TrendProps {
  series: readonly TrendSeries[];
  unit: string;
  label: string;
  height?: number;
  decimals?: number;
}

type Reading = TrendPoint & { time: number };
type Frame = { time: number; readings: Reading[][]; timed: boolean };

const colors = [
  "var(--series-1)",
  "var(--series-2)",
  "var(--series-3)",
  "var(--series-4)",
  "var(--series-5)",
];
const dateFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", ...options });
const day = dateFormat({ year: "numeric", month: "2-digit", day: "2-digit" });
const shortDay = dateFormat({ month: "2-digit", day: "2-digit" });
const clock = dateFormat({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const preciseClock = dateFormat({
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

// Calendar days and offset-less instrument readings are Taiwan local time.
// Explicit offsets remain authoritative, regardless of the viewer's timezone.
function instant(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}(?:[T ].*)?$/.test(date)) return NaN;
  const calendar = date.slice(0, 10);
  const midnight = new Date(calendar);
  if (!Number.isFinite(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== calendar)
    return NaN;
  if (date.length === 10) return Date.parse(`${date}T00:00:00+08:00`);
  return Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(date) ? date : `${date}+08:00`);
}

function prepare(series: TrendProps["series"]) {
  const frames = new Map<number, Frame>();
  let min = Infinity,
    max = -Infinity;
  const lines = series.map(({ name, color, points }, index) => {
    const readings: Reading[] = [];
    for (const point of points) {
      const time = instant(point.date);
      if (!Number.isFinite(time)) continue;
      const value = Number.isFinite(point.value) ? point.value : null;
      if (value !== null) {
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
      const reading = { ...point, time, value };
      readings.push(reading);
      const frame: Frame = frames.get(time) ?? { time, readings: [], timed: false };
      frame.timed ||= point.date.length > 10;
      (frame.readings[index] ??= []).push(reading);
      frames.set(time, frame);
    }
    return {
      name,
      color: color ?? colors[index % colors.length],
      readings: readings.sort((a, b) => a.time - b.time),
    };
  });
  return { lines, min, max, frames: Array.from(frames.values()).sort((a, b) => a.time - b.time) };
}

type Data = ReturnType<typeof prepare>;

function nearest(frames: Frame[], time: number) {
  let lo = 0,
    hi = frames.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (frames[mid].time < time) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && time - frames[lo - 1].time <= frames[lo].time - time ? lo - 1 : lo;
}

function verticalScale(min: number, max: number, height: number, decimals: number) {
  const top = 11,
    bottom = height - 27;
  const intervals = Math.max(2, Math.min(6, Math.round((bottom - top) / 40)));
  if (min === max) {
    const pad = Math.max(Math.abs(max) * 0.1, 10 ** -decimals);
    min = min === 0 ? 0 : min - pad;
    max += pad;
  }
  const rough = (max - min) / intervals;
  const magnitude = Math.floor(Math.log10(rough));
  const factor = [1, 2, 2.5, 5, 10].find((n) => n * 10 ** magnitude >= rough) ?? 10;
  const step = factor * 10 ** magnitude;
  const low = Math.floor(min / step + 1e-9);
  const high = Math.ceil(max / step - 1e-9);
  const precision = Math.max(0, -magnitude + (factor === 2.5 ? 1 : 0));
  const format = new Intl.NumberFormat("zh-TW", { maximumFractionDigits: Math.min(precision, 12) });
  const y = (value: number) => bottom - ((value / step - low) * (bottom - top)) / (high - low);
  const ticks = Array.from({ length: high - low + 1 }, (_, i) => {
    const value = (low + i) * step;
    return { label: format.format(value), y: y(value) };
  });
  return { ticks, top, bottom, y };
}

function scale(data: Data, width: number, height: number, decimals: number) {
  const { frames, min, max } = data;
  const { ticks, top, bottom, y } = verticalScale(min, max, height, decimals);
  const first = frames[0].time,
    last = frames[frames.length - 1].time;
  const span = last - first;
  const long = span >= 300 * 86_400_000;
  const short = span > 0 && span < 3 * 86_400_000 && frames.some((frame) => frame.timed);
  const withDay = short && day.format(first) !== day.format(last);
  const time = span < 240_000 ? preciseClock : clock;
  function formatX(t: number) {
    if (!span) return day.format(t) + (frames[0].timed ? ` ${time.format(t)}` : "");
    if (short) return (withDay ? `${shortDay.format(t)} ` : "") + time.format(t);
    return long ? day.format(t) : shortDay.format(t);
  }
  const halfLabel = Math.ceil(formatX(first).length * 3.25);
  const left = Math.max(halfLabel + 3, ...ticks.map((tick) => tick.label.length * 7 + 12));
  const right = Math.max(left + 1, width - halfLabel - 4);
  const x = (t: number) =>
    span ? left + ((right - left) * (t - first)) / span : (left + right) / 2;
  const spacing = 2 * halfLabel + 18;
  const columns = Math.min(6, Math.max(1, Math.floor((right - left) / spacing)));
  const dates = [first];
  for (let i = 1; i < columns; i++) {
    const t = frames[nearest(frames, first + (span * i) / columns)].time;
    const previous = dates[dates.length - 1];
    if (x(t) - x(previous) < spacing || right - x(t) < spacing) continue;
    if (formatX(t) !== formatX(previous) && formatX(t) !== formatX(last)) dates.push(t);
  }
  if (span && right - left >= 2 * halfLabel + 4) dates.push(last);
  return {
    ticks,
    top,
    bottom,
    left,
    right,
    x,
    y,
    first,
    span,
    dates: dates.map((t) => ({ x: x(t), label: formatX(t) })),
  };
}

type Scale = ReturnType<typeof scale>;

function SymbolMark({ index, x, y }: { index: number; x: number; y: number }) {
  if (index % 3 === 0) return <circle cx={x} cy={y} r="3.1" />;
  if (index % 3 === 1) return <rect x={x - 3} y={y - 3} width="6" height="6" rx="1" />;
  return <path d={`M${x} ${y - 4}l4 4-4 4-4-4Z`} />;
}

function Legend({ data, unit }: { data: Data; unit: string }) {
  return (
    <div className="trend-legend">
      {data.lines.map(({ name, color }, i) => (
        <span key={i}>
          <svg
            aria-hidden="true"
            width="22"
            height="12"
            fill="var(--surface)"
            stroke={color}
            strokeWidth="2"
          >
            <path d="M1 6H21" strokeLinecap="round" />
            <SymbolMark index={i} x={11} y={6} />
          </svg>
          {name}
        </span>
      ))}
      <span className="trend-unit">{unit}</span>
    </div>
  );
}

// Static geometry stays mounted while the cursor moves. Nulls restart the path,
// and dense series keep their true positions without one DOM node per reading.
const Curves = memo(function Curves({ data, axes }: { data: Data; axes: Scale }) {
  const { left, right, bottom, x, y } = axes;
  const shade = useId();
  return (
    <>
      {axes.ticks.map((tick, i) => (
        <g key={i}>
          <text textAnchor="end" x={left - 10} y={tick.y} dy=".34em">
            {tick.label}
          </text>
          <line
            x1={left}
            x2={right}
            y1={tick.y}
            y2={tick.y}
            className={i ? "trend-grid" : "trend-axis"}
          />
        </g>
      ))}
      {axes.dates.map((date, i) => (
        <text key={i} x={date.x} y={bottom + 20} textAnchor="middle">
          {date.label}
        </text>
      ))}
      {data.lines.map(({ color, readings }, i) => {
        let path = "";
        let area = "";
        const shaded = data.lines.length === 1;
        let startX = 0;
        const dense = readings.length * 12 > right - left;
        const marks = readings.map(({ time, value }, j) => {
          if (value === null) return null;
          const start = readings[j - 1]?.value == null || readings[j - 1]?.time === time;
          const px = x(time),
            py = y(value);
          path += `${start ? "M" : "L"}${px.toFixed(2)} ${py.toFixed(2)}`;
          if (shaded) {
            if (start) startX = px;
            area += (start ? "M" : "L") + px.toFixed(2) + " " + py.toFixed(2);
            const next = readings[j + 1];
            if (next?.value == null || next.time === time) {
              area += "L" + px.toFixed(2) + " " + bottom + "H" + startX.toFixed(2) + "Z";
            }
          }
          if (dense && !start && readings[j + 1]?.value != null && readings[j + 1]?.time !== time)
            return null;
          return <SymbolMark key={j} index={i} x={px} y={py} />;
        });
        return (
          <g
            key={i}
            stroke={color}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            fill="var(--surface)"
          >
            {shaded && (
              <>
                <defs>
                  <linearGradient id={shade} x2="0" y2="1">
                    <stop stopColor={color} stopOpacity=".18" />
                    <stop offset="1" stopColor={color} stopOpacity=".015" />
                  </linearGradient>
                </defs>
                <path d={area} stroke="none" fill={"url(#" + shade + ")"} />
              </>
            )}
            <path d={path} fill="none" strokeWidth="2.25" className="trend-curve" />
            {marks}
          </g>
        );
      })}
    </>
  );
});

function describe(data: Data, frame: Frame, unit: string, decimals: number) {
  const title = day.format(frame.time) + (frame.timed ? ` ${preciseClock.format(frame.time)}` : "");
  const number = new Intl.NumberFormat("zh-TW", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const rows = data.lines.flatMap(({ name, color }, i) => {
    const readings: (Reading | undefined)[] = frame.readings[i] ?? [undefined];
    return readings.map((reading) => ({
      name,
      color,
      note: reading?.note,
      value: reading?.value,
      text: !reading
        ? "無紀錄"
        : reading.value === null
          ? "缺測"
          : `${number.format(reading.value)} ${unit}`,
    }));
  });
  const summary = [
    title,
    ...rows.map((row) => [row.name, row.text, row.note].filter(Boolean).join(" ")),
  ].join("，");
  return { title, rows, summary };
}

function Chart({
  data,
  unit,
  label,
  height,
  decimals,
}: {
  data: Data;
  unit: string;
  label: string;
  height: number;
  decimals: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const control = useRef<HTMLInputElement>(null);
  const instructions = useId();
  const [width, setWidth] = useState(480);
  const [cursor, setCursor] = useState<number | null>(null);
  useEffect(() => {
    const plot = host.current;
    if (!plot) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(plot);
    return () => observer.disconnect();
  }, []);
  const axes = useMemo(() => scale(data, width, height, decimals), [data, width, height, decimals]);
  const frames = data.frames;
  const index = cursor === null ? frames.length - 1 : nearest(frames, cursor);
  const frame = frames[index];
  const { rows, title, summary } = useMemo(
    () => describe(data, frame, unit, decimals),
    [data, frame, unit, decimals],
  );
  const x = axes.x(frame.time);
  const tipRight = x < width / 2;
  const tooltipSpace = Math.min(240, (tipRight ? width - x : x) - 12);
  // A native range models keyboard steps by record index. Pointing at the plot
  // uses elapsed time, so a long sampling gap cannot shift the chosen record.
  function locate(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const position = ((event.clientX - bounds.left) * width) / bounds.width;
    const time = axes.first + (axes.span * (position - axes.left)) / (axes.right - axes.left);
    setCursor(frames[nearest(frames, time)].time);
  }
  return (
    <div
      className="trend-plot"
      ref={host}
      style={{ height }}
      onPointerDown={(event) => {
        event.preventDefault();
        control.current?.focus({ preventScroll: true });
        locate(event);
      }}
      onPointerMove={locate}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setCursor(null);
      }}
      onPointerCancel={() => setCursor(null)}
    >
      <span id={instructions} hidden>
        方向鍵逐筆瀏覽，Home 和 End 移到首末筆，Esc 收起提示
      </span>
      <input
        ref={control}
        type="range"
        aria-label={label}
        aria-valuetext={summary}
        aria-describedby={instructions}
        min={1}
        max={frames.length}
        step={1}
        value={index + 1}
        onChange={(e) => setCursor(frames[e.currentTarget.valueAsNumber - 1].time)}
        onFocus={() => setCursor((current) => current ?? frames[frames.length - 1].time)}
        onBlur={() => setCursor(null)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setCursor(null);
        }}
      />
      <svg aria-hidden="true" width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        <Curves data={data} axes={axes} />
        {cursor !== null && (
          <g>
            <line className="trend-cursor" x1={x} x2={x} y1={axes.top} y2={axes.bottom} />
            {rows.map(({ color, value }, i) =>
              value == null ? null : (
                <g key={i} transform={`translate(${x} ${axes.y(value)})`}>
                  <circle r="9" fill={color} opacity=".16" />
                  <circle r="4.5" fill={color} stroke="var(--surface)" strokeWidth="2" />
                </g>
              ),
            )}
          </g>
        )}
      </svg>
      {cursor !== null && (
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
  );
}

export function Trend({ series, unit, label, height = 200, decimals = 1 }: TrendProps) {
  const data = useMemo(() => prepare(series), [series]);
  return (
    <div className="trend">
      <Legend data={data} unit={unit} />
      {Number.isFinite(data.min) ? (
        <Chart
          data={data}
          unit={unit}
          label={label}
          height={Math.max(106, height)}
          decimals={Math.max(0, Math.min(12, Math.trunc(decimals)))}
        />
      ) : (
        <div className="trend-empty" style={{ height }}>
          {label}尚無量測資料
        </div>
      )}
    </div>
  );
}
