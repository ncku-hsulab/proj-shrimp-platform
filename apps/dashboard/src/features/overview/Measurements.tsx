import { useState } from "react";
import { motion } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { Trend } from "@ui";
import type { Detail } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { useJump } from "@/hooks/useJump";
import { fmt } from "@/lib/farm";
import { growthSeries } from "@/lib/growth";
import { shortDate, formatTime } from "@/lib/time";
import { Segments } from "@/components/FarmControls";

const options = [
  { label: "均重", value: "weight" },
  { label: "水溫", value: "temperature" },
  { label: "溶氧", value: "oxygen" },
] as const;
type Series = (typeof options)[number]["value"];
type Mark = { date: string; value: number | null; note?: string };

// A measurement occupies one bar, including gaps. Height always starts from 0.
// Multi-batch observations use the standard chart and never share a trend line.
function Bars({ points, unit, label }: { points: readonly Mark[]; unit: string; label: string }) {
  const jump = useJump();
  const { selected } = useApp();
  const [cursor, selectIndex] = useState<number>();
  const latest = points.findLastIndex((p) => p.value !== null);
  const index = cursor ?? latest;
  const current = points[index] ?? points[latest];
  const max = Math.max(...points.map((point) => point.value ?? 0), 0.01);
  const when = current.date.length > 10 ? formatTime(current.date) : shortDate(current.date);
  return (
    <>
      <div className="trend-value" aria-live="polite">
        <strong>{fmt(current.value ?? undefined, 3)}</strong>
        <span>{unit}</span>
        <time dateTime={current.date}>{when}</time>
      </div>
      <div className="preview-samples" onPointerLeave={() => selectIndex(undefined)}>
        <div className="sample-bars" aria-hidden="true">
          {points.map((p, i) => (
            <i
              key={p.date + i}
              data-current={index === i || undefined}
              data-null={p.value === null || undefined}
            >
              <motion.span
                initial={false}
                animate={{ scaleY: p.value === null ? 0 : Math.max(0.035, p.value / max) }}
                transition={{ duration: 0.19 }}
              />
            </i>
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={points.length - 1}
          value={index}
          aria-label={label + "最近量測，方向鍵查看，Enter 開啟池期報表"}
          aria-valuetext={`${current.date} ${fmt(current.value ?? undefined, 3)} ${unit}`}
          onChange={(e) => selectIndex(Number(e.target.value))}
          onPointerMove={(e) => {
            if (e.pointerType !== "mouse" || e.buttons) return;
            const area = e.currentTarget.getBoundingClientRect();
            selectIndex(
              Math.max(
                0,
                Math.min(
                  points.length - 1,
                  Math.floor((points.length * (e.clientX - area.left)) / area.width),
                ),
              ),
            );
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") jump.report(selected);
          }}
          onBlur={() => selectIndex(undefined)}
        />
      </div>
      <div className="sample-source">
        <span>{current.note || label}</span>
        <span>最近 {points.length} 筆</span>
      </div>
    </>
  );
}
// Prefer a graph with readings. Once the operator chooses a metric, keep
// that choice even if a correction removes the last reading in this cycle.
function initialMeasure(data: Detail): Series {
  if (data.metrics?.growth?.some((p) => p.weightG !== undefined)) return "weight";
  const readings = data.water.slice(-36);
  if (readings.some((p) => p.data.temperature !== undefined)) return "temperature";
  if (readings.some((p) => p.data.oxygen !== undefined)) return "oxygen";
  return "weight";
}

export function Measurements({ data }: { data: Detail }) {
  const { board, selected } = useApp();
  const [choice, setMode] = useWorkspaceState<Series | undefined>(
    ["preview.measure", selected.site, selected.code, data.current].join(":"),
    undefined,
  );
  const mode = choice ?? initialMeasure(data);
  const jump = useJump();
  const weight = mode === "weight";
  const label = options.find((v) => v.value === mode)?.label ?? "";
  const unit = weight ? "g／尾" : mode === "temperature" ? "°C" : "mg/L";
  const series =
    mode === "weight"
      ? growthSeries(board, data.metrics?.growth ?? [])
      : [
          {
            name: label,
            points: data.water
              .slice(-36)
              .map((row) => ({ date: row.at, value: row.data[mode] ?? null })),
          },
        ];
  const valid = series.filter((s) => s.points.some((p) => p.value !== null));
  const recent = valid[0]?.points.slice(-36) ?? [];
  return (
    <section className="mini-plot">
      <div className="split">
        <Segments name="趨勢項目" value={mode} items={options} choose={setMode} />
        <button
          aria-label="展開養殖趨勢"
          title="展開養殖趨勢"
          className="expand-chart"
          type="button"
          onClick={() => jump.report(selected)}
        >
          <ArrowUpRight size={15} />
        </button>
      </div>
      {valid.length > 1 ? (
        <Trend label={selected.code + " 批次均重"} series={valid} height={143} unit={unit} />
      ) : recent.some((p) => p.value !== null) ? (
        <Bars key={selected.code + mode} points={recent} label={valid[0].name} unit={unit} />
      ) : (
        <p className="no-samples">近期尚無{label}紀錄</p>
      )}
      {weight && data.metrics?.latestAdg !== undefined && (
        <div className="adg">
          <span>日增重</span>
          <b>{fmt(data.metrics.latestAdg, 3)} g</b>
        </div>
      )}
    </section>
  );
}
