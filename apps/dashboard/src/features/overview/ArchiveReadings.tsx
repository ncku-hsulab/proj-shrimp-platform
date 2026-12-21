import { useState } from "react";
import { Segments, Trend } from "@ui";
import type { ArchiveCoverage } from "@/api/types";
import { formatTime } from "@/lib/time";
import "./archive-readings.css";

const metrics = [
  { value: "temperature", label: "水溫", unit: "°C", color: "var(--series-3)" },
  { value: "oxygen", label: "溶氧", unit: "mg/L", color: "var(--series-4)" },
  { value: "ph", label: "pH", unit: "", color: "var(--series-5)" },
  { value: "weightG", label: "均重", unit: "g／尾", color: "var(--series-1)" },
  { value: "feedG", label: "投料", unit: "g", color: "var(--series-3)" },
] as const;

export function ArchiveReadings({ data }: { data: ArchiveCoverage }) {
  const [choice, choose] = useState<string>();
  const available = metrics.flatMap((metric) => {
    const points = data.readings.flatMap((row) => {
      const value = row[metric.value];
      return value == null ? [] : [{ date: row.at, value }];
    });
    return points.length ? [{ ...metric, points }] : [];
  });
  if (!available.length) return null;
  const { label, points, unit, color, value } =
    available.find((item) => item.value === choice) ?? available[0];
  const first = points[0].date.slice(0, 10);
  const last = points[points.length - 1].date.slice(0, 10);
  return (
    <section className="archive-readings">
      <div className="split">
        <h3>原表量測</h3>
        <small>{first === last ? first : first + " – " + last}</small>
      </div>
      {available.some((m) => m.points.length > 1) ? (
        <>
          {available.length > 1 ? (
            <Segments name="原表量測項目" value={value} items={available} choose={choose} />
          ) : (
            <strong>{label}</strong>
          )}
          <Trend
            key={value}
            label={data.pond + " 原表" + label}
            readout
            height={132}
            decimals={3}
            series={[{ name: label, points, color, style: "scatter" }]}
            unit={unit}
          />
        </>
      ) : (
        <div className="archive-values">
          {available.map((m) => (
            <div key={m.value}>
              <small>
                {m.label} {m.unit}
              </small>
              <strong>{m.points[0].value}</strong>
              <small>
                {m.points[0].date.length > 10 ? formatTime(m.points[0].date) : m.points[0].date}
              </small>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
