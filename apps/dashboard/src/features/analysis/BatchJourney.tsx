import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/app/context";
import { TraceFlow } from "../trace/TraceFlow";
import { PondCode } from "@/components/PondCode";
import { Disclosure } from "@ui";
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
  const selectedRow = items.find((r) => r.id === selected);
  const ordered = items.toSorted((a, b) =>
    (a.points[0]?.day ?? "~").localeCompare(b.points[0]?.day ?? "~"),
  );
  return (
    <div className="batch-journey">
      {id && <RecordedFlow id={id} />}
      <Disclosure
        label={id ? "各池秤重明細" : "歷史秤重分布"}
        initial={!id}
        summary={selectedRow ? selectedRow.pond || "所選池段" : items.length + " 段"}
      >
        {!id && <p className="fine">日期為原表秤重區間，未提供移池單。</p>}
        <div className="growth-tree">
          <button aria-pressed={!selected} onClick={() => choose("")}>
            整批
          </button>
          <div>
            {ordered.map((row) => {
              const start = row.points[0]?.day,
                end = row.points.at(-1)?.day;
              const labels = weightSeries([row]).map((s) => s.name);
              return (
                <button
                  key={row.id}
                  aria-pressed={selected === row.id}
                  onClick={() => choose(row.id)}
                  aria-label={[row.name, row.pond, start, ...labels].filter(Boolean).join(" ")}
                >
                  <b>{row.pond ? <PondCode code={row.pond} /> : "池位未登記"}</b>
                  <span>{labels.join(" · ")}</span>
                  <small>{start ? start + (end !== start ? " – " + end : "") : "尚無秤重"}</small>
                </button>
              );
            })}
          </div>
        </div>
      </Disclosure>
    </div>
  );
}
