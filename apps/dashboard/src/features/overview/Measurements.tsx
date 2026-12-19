import { useMemo } from "react";
import { ArrowUpRight } from "lucide-react";
import { Segments, Trend } from "@ui";
import type { Detail } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { useJump } from "@/hooks/useJump";
import { fmt } from "@/lib/farm";
import { growthSeries } from "@/lib/growth";

const options = [
  { label: "均重", value: "weight", unit: "g／尾", color: "var(--series-1)" },
  { label: "水溫", value: "temperature", unit: "°C", color: "var(--series-3)" },
  { label: "溶氧", value: "oxygen", unit: "mg/L", color: "var(--series-4)" },
] as const;
type Series = (typeof options)[number]["value"];

function initialMeasure(data: Detail): Series {
  if (data.metrics?.growth?.some((p) => p.weightG !== undefined)) return "weight";
  const readings = data.water.slice(-36);
  if (readings.some((p) => p.data.temperature !== undefined)) return "temperature";
  if (readings.some((p) => p.data.oxygen !== undefined)) return "oxygen";
  return "weight";
}

export function Measurements({ data, sheet }: { data: Detail; sheet: boolean }) {
  const { board, selected } = useApp();
  const [choice, setMode] = useWorkspaceState<Series | undefined>(
    ["preview.measure", selected.site, selected.code, data.current].join(":"),
    undefined,
  );
  const mode = choice ?? initialMeasure(data);
  const jump = useJump();
  const { label, unit, color } = options.find((option) => option.value === mode) ?? options[0];
  const series = useMemo(() => {
    if (mode === "weight") {
      const groups = growthSeries(board, data.metrics?.growth ?? []).filter((group) =>
        group.points.some((point) => point.value !== null),
      );
      // Retain the distinct series of every batch and sex in mixed ponds.
      if (groups.length !== 1) return groups;
      const [group] = groups;
      const recent = group.points.slice(-36);
      return [{ ...group, points: recent.some((p) => p.value !== null) ? recent : group.points }];
    }
    const points = data.water
      .slice(-36)
      .map((row) => ({ date: row.at, value: row.data[mode] ?? null }));
    return points.some((point) => point.value !== null) ? [{ name: label, color, points }] : [];
  }, [board, data, mode, label, color]);
  const open = () => jump.report(selected);
  return (
    <section className="mini-plot">
      <div className="split measure-select">
        <Segments name="趨勢項目" value={mode} items={options} choose={setMode} />
        <button type="button" className="expand-chart" onClick={open}>
          池期報表 <ArrowUpRight size={15} />
        </button>
      </div>
      {series.length > 0 ? (
        <div className="preview-samples">
          <Trend
            key={mode}
            label={selected.code + " " + label + "最近量測"}
            readout
            series={series}
            height={sheet ? 126 : 145}
            unit={unit}
            decimals={3}
            onOpen={open}
          />
          {mode === "weight" && series.length === 1 && (
            <div className="measure-context">
              <span>{series[0].name}</span>
              {data.metrics?.latestAdg !== undefined && (
                <span>日增重 {fmt(data.metrics.latestAdg, 3)} g</span>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="no-samples">近期尚無{label}紀錄</div>
      )}
    </section>
  );
}
