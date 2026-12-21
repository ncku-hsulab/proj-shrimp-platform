import { mass, massInGrams } from "@/lib/mass";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ShrimpMark } from "./ShrimpMark";
import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/app/context";
import { TraceFlow } from "../trace/TraceFlow";
import { PondCode } from "@/components/PondCode";
import type { Lineage } from "@/api/types";
import { weightSeries } from "./familyWeights";
import "./batch-journey.css";

function RecordedFlow({ id }: { id: string }) {
  const { queries } = useApp();
  const trace = useQuery(queries.trace(id));
  if (trace.isError)
    return (
      <button className="inline-link" onClick={() => void trace.refetch()}>
        流向載入失敗，重試
      </button>
    );
  return trace.data ? (
    <TraceFlow batch={id} trace={trace.data} graphRef={null} />
  ) : (
    <output>讀取移池紀錄…</output>
  );
}

export function BatchJourney({
  items,
  selected,
  choose,
}: {
  items: Lineage[];
  selected: string;
  choose: (id: string) => void;
}) {
  const id = items[0].batchId;

  const ordered = items
    .map((row) => {
      const series = weightSeries([row]);
      const dates = series.flatMap((line) => line.points.map((point) => point.date)).sort();
      return { row, series, first: dates[0], last: dates.at(-1) };
    })
    .sort((a, b) => (a.first ?? "~").localeCompare(b.first ?? "~"));
  const first = ordered[0]?.first;
  const last = ordered
    .flatMap((entry) => (entry.last ? [entry.last] : []))
    .sort()
    .at(-1);
  const pageSize = 4;
  const [offset, setOffset] = useState(
    () =>
      Math.floor(
        Math.max(
          0,
          ordered.findIndex((item) => item.row.id === selected),
        ) / pageSize,
      ) * pageSize,
  );
  const start = Math.min(offset, Math.floor((ordered.length - 1) / pageSize) * pageSize);
  const page = ordered.slice(start, start + pageSize);

  // Use the entire batch's date domain even while paging. Spans connect only
  // measurements of a single series, never inferred transfers or occupancy.
  function position(day: string) {
    if (!first || !last || first === last) return "50%";
    return (
      ((Date.parse(day) - Date.parse(first)) / (Date.parse(last) - Date.parse(first))) * 100 + "%"
    );
  }
  return (
    <div className="batch-journey">
      {id && <RecordedFlow id={id} />}
      <header className="journey-heading">
        <h3>{id ? "各池秤重" : "歷史秤重分布"}</h3>
        {ordered.length > pageSize && (
          <div>
            <button
              aria-label="前一頁池段"
              disabled={!start}
              onClick={() => setOffset(start - pageSize)}
            >
              <ChevronLeft size={16} />
            </button>
            <small aria-live="polite">
              {start + 1}–{start + page.length} / {ordered.length}
            </small>
            <button
              aria-label="下一頁池段"
              disabled={start + pageSize >= ordered.length}
              onClick={() => setOffset(start + pageSize)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </header>
      {!id && <p className="fine">原表僅列秤重日，無法確認移池日期。</p>}
      <div className="growth-tree">
        <button aria-pressed={!selected} onClick={() => choose("")}>
          整批
        </button>
        {first && last && (
          <div className="journey-axis">
            <small>池位與秤重日期</small>
            <small>
              {first === last ? (
                <time>{first}</time>
              ) : (
                <>
                  <time>{first}</time>
                  <time>{last}</time>
                </>
              )}
            </small>
            <small>最近 g／尾</small>
          </div>
        )}
        <div className="journey-rows" key={start}>
          {page.map(({ row, first: startDay, last: endDay, series }) => (
            <button
              key={row.id}
              aria-pressed={selected === row.id}
              onClick={() => choose(row.id)}
              aria-label={[row.name, row.pond, startDay, ...series.map((s) => s.name)]
                .filter(Boolean)
                .join(" ")}
            >
              <span className="journey-pond">
                <b>{row.pond ? <PondCode code={row.pond} /> : "池位未登記"}</b>
                <small>
                  {startDay
                    ? startDay +
                      (endDay !== startDay
                        ? " – " +
                          (endDay?.slice(0, 4) === startDay.slice(0, 4) ? endDay.slice(5) : endDay)
                        : "")
                    : "尚無秤重"}
                </small>
              </span>
              <span className="journey-lanes">
                {series.map((line) => {
                  const recent = line.points.at(-1)!;
                  return (
                    <span className="journey-lane" key={line.sex} style={{ color: line.color }}>
                      <span>
                        <ShrimpMark line={line} />
                        {line.name}
                      </span>
                      <span className="journey-track">
                        <i
                          style={{
                            left: position(line.points[0].date),
                            right: "calc(100% - " + position(recent.date) + ")",
                          }}
                        />
                        {line.points.map((point) => (
                          <i
                            key={point.date}
                            title={point.date + " · " + mass(point.value) + "／尾"}
                            style={{ left: position(point.date) }}
                          />
                        ))}
                      </span>
                      <strong>{massInGrams(recent.value)}</strong>
                    </span>
                  );
                })}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
