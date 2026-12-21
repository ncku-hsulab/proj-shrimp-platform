import { ChevronRight } from "lucide-react";
import { weightSeries } from "./familyWeights";
import type { GrowthGroup } from "./lineage";

// All rows use the same vertical scale. The horizontal axis is elapsed time
// since the first actual reading, never inferred age or stocking date.
export function BatchComparison({
  batches,
  select,
}: {
  batches: GrowthGroup[];
  select: (key: string) => void;
}) {
  const data = batches.map((batch) => {
    const lines = weightSeries(batch.items);
    const points = lines.flatMap((l) => l.points);
    const dates = points.map((p) => Date.parse(p.date));
    const start = Math.min(...dates);
    return {
      batch,
      lines,
      start,
      span: Math.max(...dates) - start,
      max: Math.max(0, ...points.map((p) => p.value)),
    };
  });
  const peak = Math.max(1, ...data.map((d) => d.max));
  const span = Math.max(86400000, ...data.map((d) => d.span));
  return (
    <div className="batch-compare">
      <div className="weight-note">
        首次秤重起算 · 0–{span / 86400000} 天　縱軸 0–{Math.ceil(peak)} g／尾
      </div>
      {data.map(({ batch, lines, start }) => (
        <button key={batch.key} onClick={() => select(batch.key)}>
          <span>
            <b>{batch.title}</b>
            <small>
              {lines.length ? new Date(start).toISOString().slice(0, 10) + " 起" : "尚無秤重"}
            </small>
          </span>
          <svg aria-hidden viewBox="0 0 260 60" preserveAspectRatio="none">
            <path d="M4 56H256" stroke="var(--line)" />
            {lines.map((line) => {
              const coords = line.points.map((p) => [
                4 + ((Date.parse(p.date) - start) / span) * 252,
                56 - (p.value / Math.ceil(peak)) * 52,
              ]);
              return (
                <g key={line.sex} stroke={line.color} fill="none">
                  <polyline
                    points={coords.map((c) => c.join(",")).join(" ")}
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                  />
                  {coords.map(([x, y], i) => (
                    <circle key={i} cx={x} cy={y} r={2} fill={line.color} />
                  ))}
                </g>
              );
            })}
          </svg>
          <span>
            {lines.map((line) => (
              <small key={line.sex} style={{ color: line.color }}>
                {line.name} {line.points.at(-1)?.value.toFixed(2)} g
              </small>
            ))}
          </span>
          <ChevronRight size={15} />
        </button>
      ))}
    </div>
  );
}
