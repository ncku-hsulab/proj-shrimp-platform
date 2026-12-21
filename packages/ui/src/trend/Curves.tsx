import { memo, useId, type ReactElement } from "react";
import type { TrendData } from "./data";
import type { Scale } from "./scale";

function SymbolMark({ index, x, y }: { index: number; x: number; y: number }) {
  if (index % 3 === 0) return <circle cx={x} cy={y} r="3.1" />;
  if (index % 3 === 1) return <rect x={x - 3} y={y - 3} width="6" height="6" rx="1" />;
  return <path d={`M${x} ${y - 4}l4 4-4 4-4-4Z`} />;
}

export function Legend({ data, unit }: { data: TrendData; unit: string }) {
  return (
    <div className="trend-legend">
      {data.lines.map(({ name, color, symbol, style }, i) => (
        <span key={i}>
          <svg
            aria-hidden="true"
            width="22"
            height="12"
            fill="var(--surface)"
            stroke={color}
            strokeWidth="2"
          >
            {style !== "scatter" && (
              <path
                d="M1 6H21"
                strokeDasharray={style === "dashed" ? "3 3" : undefined}
                strokeLinecap="round"
              />
            )}
            <SymbolMark index={symbol} x={11} y={6} />
          </svg>
          {name}
        </span>
      ))}
      <span className="trend-unit">{unit}</span>
    </div>
  );
}

function Grid({ axes }: { axes: Scale }) {
  const { left, right, bottom } = axes;
  return (
    <>
      {axes.ticks.map((tick, i) => (
        <g key={i}>
          <text
            textAnchor="end"
            x={axes.compact ? axes.width - 1 : left - 10}
            y={tick.y}
            dy=".34em"
          >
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
        <text
          key={i}
          x={date.x}
          y={bottom + 21}
          textAnchor={
            !axes.compact || !axes.span
              ? "middle"
              : i === 0
                ? "start"
                : i === axes.dates.length - 1
                  ? "end"
                  : "middle"
          }
        >
          {date.label}
        </text>
      ))}
    </>
  );
}

function Curve({
  line,
  axes,
  index,
  shade,
}: {
  line: TrendData["lines"][number];
  axes: Scale;
  index: number;
  shade?: string;
}) {
  const { color, readings } = line;
  const { left, right, bottom, x, y } = axes;
  let path = "";
  let area = "";
  let startX = 0;
  const dense = readings.length * 12 > right - left;
  const marks: ReactElement[] = [];
  for (const [j, { time, value }] of readings.entries()) {
    if (value === null) continue;

    const prev = readings[j - 1],
      next = readings[j + 1];
    const start = prev?.value == null || prev.time === time;
    const end = next?.value == null || next.time === time;
    const px = x(time),
      py = y(value);
    const segment = `${start ? "M" : "L"}${px.toFixed(2)} ${py.toFixed(2)}`;

    path += segment;
    if (shade) {
      if (start) startX = px;
      area += segment;
      if (end) area += "L" + px.toFixed(2) + " " + bottom + "H" + startX.toFixed(2) + "Z";
    }
    if (line.style !== "scatter" && dense && !start && !end) continue;
    if (!shade) {
      marks.push(<SymbolMark key={j} index={index} x={px} y={py} />);
      continue;
    }
    const isolated = start && end;
    marks.push(
      <circle
        key={j}
        cx={px}
        cy={py}
        r={isolated ? 3.5 : 2.25}
        fill={color}
        stroke="var(--plot-paper)"
        strokeWidth={isolated ? 1 : 0.8}
      />,
    );
  }
  return (
    <g
      stroke={color}
      strokeWidth="2"
      strokeLinejoin="round"
      strokeLinecap="round"
      fill="var(--surface)"
    >
      {shade && (
        <>
          <defs>
            <linearGradient
              id={shade}
              gradientUnits="userSpaceOnUse"
              x2="0"
              y1={axes.top}
              y2={bottom}
            >
              <stop stopColor={color} stopOpacity=".24" />
              <stop offset=".65" stopColor={color} stopOpacity=".075" />
              <stop offset="1" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={area} stroke="none" fill={"url(#" + shade + ")"} />
        </>
      )}
      {line.style !== "scatter" && (
        <path
          d={path}
          strokeDasharray={line.style === "dashed" ? "6 5" : undefined}
          fill="none"
          strokeWidth={axes.compact ? 2 : 2.25}
          className="trend-curve"
        />
      )}
      {marks}
    </g>
  );
}

// Static geometry stays mounted while the cursor moves. Nulls restart the path,
// and dense series keep their true positions without one DOM node per reading.
export const Curves = memo(function Curves({ data, axes }: { data: TrendData; axes: Scale }) {
  const shade = useId();
  return (
    <>
      <Grid axes={axes} />
      {data.lines.map((line, index) => (
        <Curve
          key={index}
          line={line}
          index={line.symbol}
          axes={axes}
          shade={
            data.lines.length === 1 && line.style === undefined && line.symbol === 0
              ? shade
              : undefined
          }
        />
      ))}
    </>
  );
});
