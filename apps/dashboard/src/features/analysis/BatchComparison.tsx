import { massInGrams } from "@/lib/mass";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Segments, Selector, Trend } from "@ui";
import { motion, useReducedMotion } from "motion/react";
import { compareBatches, type Comparison, type ComparedBatch } from "./comparison";
import type { GrowthGroup } from "./lineage";
import { ShrimpMark } from "./ShrimpMark";
import { lineageLabel } from "./batchLabel";
import "./comparison.css";

const modes = [
  { value: "age", label: "蝦齡對齊" },
  { value: "calendar", label: "日期排列" },
  { value: "elapsed", label: "首測對齊" },
  { value: "overlay", label: "疊圖" },
] as const;

export function BatchComparison({
  batches,
  select,
}: {
  batches: GrowthGroup[];
  select: (key: string) => void;
}) {
  const data = useMemo(() => compareBatches(batches), [batches]);
  const [page, setPage] = useState(0);
  const [mode, setMode] = useState<(typeof modes)[number]["value"]>(
    data.ageCount ? "age" : "calendar",
  );
  const reduced = useReducedMotion();
  const start = Math.min(page * 4, Math.max(0, Math.floor((data.rows.length - 1) / 4) * 4));
  const rows = data.rows.slice(start, start + 4);
  const calendar = mode === "calendar";
  const age = mode === "age";
  const span = age ? data.maxAge : data.duration;
  return (
    <section className="compare-view" aria-label="分批比較">
      <div className="compare-tools">
        <Segments
          name="批次圖表排列"
          items={data.ageCount ? modes : modes.slice(1)}
          value={mode}
          choose={setMode}
          indicator="capsule"
        />
        {data.rows.length > 4 && (
          <div>
            <button
              aria-label="上一頁批次"
              disabled={!start}
              onClick={() => setPage(start / 4 - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <small aria-live="polite">
              {start + 1}–{start + rows.length} / {data.rows.length}
            </small>
            <button
              aria-label="下一頁批次"
              disabled={start + 4 >= data.rows.length}
              onClick={() => setPage(start / 4 + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
      <motion.div
        key={mode + page}
        initial={reduced ? false : { opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.17 }}
      >
        {mode === "overlay" ? (
          <Overlay rows={rows} />
        ) : (
          <>
            <div className="compare-axis">
              <small>首測日 · 新至舊</small>
              <small>
                {calendar ? data.first : age ? "0 日齡" : "首測日"}{" "}
                <span>
                  {calendar
                    ? data.last
                    : age
                      ? span / 86400000 + " 日齡"
                      : "第 " + span / 86400000 + " 天"}
                </span>
              </small>
              <small>最近均重 g／尾</small>
            </div>
            <div className="batch-compare">
              {rows.map((row) => (
                <button
                  key={row.group.key}
                  onClick={() => select(row.group.key)}
                  aria-label={"查看批次 " + lineageLabel(row.group.items[0])}
                >
                  <span>
                    <b>{row.code}</b>
                    <small>
                      {row.birth ? "出生 " + row.birth : row.first ? row.first + " 起" : "尚無秤重"}
                    </small>
                  </span>
                  {age && !row.ageStart ? (
                    <small>
                      {!row.lines.length ? "尚無秤重" : row.birth ? "日期待核" : "生日待核"}
                    </small>
                  ) : (
                    <MiniPlot row={row} data={data} calendar={calendar} age={age} />
                  )}
                  <span>
                    {row.lines.map((line) => (
                      <small key={line.sex} title={line.points.at(-1)?.date}>
                        <ShrimpMark line={line} />
                        {line.sex === "mixed" ? "未分" : line.sex === "male" ? "公" : "母"}{" "}
                        {massInGrams(line.points.at(-1)?.value ?? 0)}
                      </small>
                    ))}
                  </span>
                </button>
              ))}
            </div>
            <div className="weight-note">
              {age
                ? "出生日為 0 日齡 · " + data.ageCount + "/" + data.rows.length + " 批可對齊 · "
                : !data.ageCount
                  ? "無可核對的生日 · "
                  : ""}
              各圖共用 0–{data.peak} g／尾刻度 · 點選批次查看明細
            </div>
          </>
        )}
      </motion.div>
    </section>
  );
}

function MiniPlot({
  row,
  data,
  calendar,
  age,
}: {
  row: ComparedBatch;
  data: Comparison;
  calendar: boolean;
  age: boolean;
}) {
  const start = Date.parse((calendar ? data.first : age ? row.ageStart : row.first) ?? "");
  const span = calendar ? Date.parse(data.last ?? "") - start : age ? data.maxAge : data.duration;
  return (
    <svg aria-hidden viewBox="0 0 260 62" preserveAspectRatio="none">
      <path
        d="M4 57H256 M4 31H256 M67 5V57 M130 5V57 M193 5V57"
        stroke="var(--line)"
        strokeDasharray="3 3"
      />
      {row.lines.map((line) => {
        const coords = line.points.map((p) => [
          span ? 4 + ((Date.parse(p.date) - start) / span) * 252 : age ? 4 : 130,
          57 - (p.value / data.peak) * 52,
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
  );
}

function Overlay({ rows }: { rows: ComparedBatch[] }) {
  const [sex, set] = useState("");
  const options = [...new Map(rows.flatMap((r) => r.lines.map((l) => [l.sex, l.name] as const)))];
  const active = options.find(([key]) => key === sex)?.[0] ?? options[0]?.[0];
  const series = rows.flatMap((row, index) => {
    const line = row.lines.find((l) => l.sex === active);
    if (!line) return [];
    return [
      {
        name: lineageLabel(row.group.items[0]),
        points: line.points,
        color: "var(--series-" + [4, 3, 5, 1][index] + ")",
      },
    ];
  });
  if (!series.length) return <p>這一頁尚無可比較的量測。</p>;
  return (
    <>
      <div className="compare-filter">
        <Selector aria-label="疊圖樣本性別" value={active} onValueChange={set}>
          {options.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </Selector>
        <small>按量測日期 · 本頁 {series.length} 批有紀錄 · 每色一批</small>
      </div>
      <Trend label="各批次平均體重" height={230} decimals={2} unit="g／尾" series={series} />
    </>
  );
}
