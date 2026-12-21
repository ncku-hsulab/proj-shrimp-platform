import { massParts } from "@/lib/mass";
import { usePlotHeight } from "./usePlotHeight";
import { ShrimpMark } from "./ShrimpMark";
import { useState } from "react";
import type { Lineage } from "@/api/types";
import { RangeTrend } from "@/components/RangeTrend";
import { Empty } from "@/components/States";
import { weightSeries } from "./familyWeights";

type Props = {
  rows: Lineage[];
  compare?: Lineage[];
  kind: string;
  scatter: boolean;
  height: number;
};
export function GrowthPlot({ rows, compare, kind, scatter, height }: Props) {
  const fit = usePlotHeight(height);
  const [focus, setFocus] = useState("");
  const lines = weightSeries(rows).map((line) => ({
    ...line,
    name: compare ? "安南 · " + line.name : line.name,
    style: scatter ? ("scatter" as const) : ("line" as const),
  }));
  const east = weightSeries(compare ?? []).map((line) => ({
    ...line,
    style: "dashed" as const,
    name: "花蓮 · " + line.name,
  }));
  const all = [...lines, ...east];
  if (!all.length) return <Empty title="尚無可歸屬的秤重紀錄" />;
  const active = all.find((line) => line.name === focus);
  return (
    <div className="growth-plot" ref={fit.ref}>
      <RangeTrend
        label={kind + "平均體重"}
        height={fit.height}
        unit="g／尾"
        decimals={2}
        series={all}
        visible={active ? (line) => line.name === active.name : undefined}
        summary={({ start, end }) => (
          <div className="lineage-summary weight-keys" data-comparing={!!compare || undefined}>
            <dl data-single={all.length === 1 || undefined}>
              {all.map((line) => {
                const p = line.points.filter((r) => r.date >= start && r.date <= end).at(-1);
                const chosen = active?.name === line.name;
                return (
                  <div key={line.name} data-muted={!!active && !chosen}>
                    <dt>
                      <button
                        type="button"
                        disabled={all.length === 1}
                        aria-pressed={chosen}
                        aria-label={"單獨顯示" + line.name}
                        onClick={() => setFocus(chosen ? "" : line.name)}
                      >
                        <ShrimpMark line={line} />
                        {line.name}
                      </button>
                    </dt>
                    <dd>
                      {p ? massParts(p.value).value : "—"}{" "}
                      <small>{p ? massParts(p.value).unit : "g"}／尾</small>
                    </dd>
                    <dt>
                      {p ? (
                        <>
                          <time>{p.date.replaceAll("-", "/")}</time> · {p.coverage}
                        </>
                      ) : (
                        "本期未測"
                      )}
                    </dt>
                    {p && <dt>{p.method}</dt>}
                  </div>
                );
              })}
            </dl>
            {(scatter || east.length > 0 || active) && (
              <div className="weight-note">
                <span>
                  {scatter ? "每日跨批均重 · 各日量測批次可能不同" : "同批次均重 · 依秤重日連線"}
                  {east.length > 0 && " · 虛線為花蓮"}
                </span>
                {active && (
                  <button className="inline-link" onClick={() => setFocus("")}>
                    全部顯示
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      />
    </div>
  );
}
