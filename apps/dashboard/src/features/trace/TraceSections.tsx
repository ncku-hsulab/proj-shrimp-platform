import { RangeTrend } from "@/components/RangeTrend";
import { PondCode } from "@/components/PondCode";
import { ArrowRight, ArrowUpRight, MapPin } from "lucide-react";

import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { useJump } from "@/hooks/useJump";
import { Segments } from "@/components/FarmControls";
import { Empty } from "@/components/States";
import type { Trace } from "@/api/types";
import { fmt, pondName, sexNames, sites } from "@/lib/farm";
import { formatTime, shortDate } from "@/lib/time";
import { RecordLink } from "./FlowDetails";
import { groupLegs, movementLabels } from "./flow";
export function Growth({ trace: t }: { trace: Trace }) {
  const [scope, setScope] = useWorkspaceState<"batch" | "pond">("traceScope", "batch");
  const chart = t.stays.flatMap((stay) => {
    const values = stay.samples.filter((s) => s.scope === scope);
    return Array.from(new Set(values.map((x) => x.sex))).map((sex) => ({
      name:
        pondName(stay.site, stay.pond) +
        (sex === "mixed" ? "" : " · " + sexNames[sex as keyof typeof sexNames]),
      points: values.filter((x) => x.sex === sex).map((x) => ({ date: x.at, value: x.weightG })),
    }));
  });
  return (
    <section className="panel">
      <div className="section-head wrap">
        <h2>各池成長比較</h2>
        <Segments
          name="比較範圍"
          value={scope}
          choose={setScope}
          items={[
            { value: "batch", label: "指定批次" },
            { value: "pond", label: "整池參考" },
          ]}
        />
      </div>
      <div className="trace-chart">
        {chart.length ? (
          <RangeTrend series={chart} label="兩場抽樣均重比較" unit="g／尾" height={225} />
        ) : (
          <Empty
            title={scope === "batch" ? "尚無指定這一批的秤重" : "尚無占缸期間的整池秤重"}
            detail={
              scope === "batch"
                ? "可切到「整池參考」查看同期池況。"
                : "只有明確登記整池的秤重才會列出。"
            }
          />
        )}
        {chart.length > 0 && scope === "pond" && (
          <p className="fine">整池平均可能包含其他批次，僅供參考。</p>
        )}
      </div>
    </section>
  );
}
export function Movements({ trace: t, batch }: { trace: Trace; batch: string }) {
  const { board } = useApp();
  const jump = useJump();
  const groups = groupLegs(t.legs);
  return (
    <section className="panel">
      <div className="section-head">
        <h2>批次異動</h2>
        <span className="fine">{groups.length} 筆</span>
      </div>
      <ol className="trace-steps">
        {groups.toReversed().map((group) => {
          const leg = group[0];
          return (
            <li key={leg.eventId}>
              <div>
                <time>{formatTime(leg.at)}</time>
                <RecordLink batch={batch} leg={leg} label="查原單" />
              </div>
              <span className="chip">{movementLabels[leg.reason] ?? leg.reason}</span>
              <div className="leg-lines">
                {group.map((l, index) => (
                  <span key={index}>
                    {index > 0 &&
                      (group[index - 1].delta < 0 && l.delta > 0 ? <ArrowRight size={14} /> : "、")}
                    <button
                      type="button"
                      className="inline-link"
                      onClick={() => jump.pond(l.site, l.pond)}
                    >
                      <PondCode site={l.site} code={l.pond}>
                        {pondName(l.site, l.pond)}
                      </PondCode>
                    </button>
                    {l.sex !== "mixed" && sexNames[l.sex as keyof typeof sexNames]}{" "}
                    <b>
                      {l.delta > 0 ? "+" : ""}
                      {fmt(l.delta)}
                    </b>{" "}
                    尾
                  </span>
                ))}
              </div>
            </li>
          );
        })}
      </ol>

      {!groups.length && <p className="fine">尚無異動</p>}
      {t.stays.some((x) => x.count === 0) && (
        <>
          <h3>曾經在池</h3>{" "}
          <div className="inset destinations">
            {t.stays
              .filter((x) => x.count === 0)
              .map((x) => (
                <button
                  type="button"
                  title="查看此池期報表"
                  key={x.cycleId}
                  onClick={() => {
                    const p = board.ponds.find((p) => p.site === x.site && p.code === x.pond);
                    if (p) jump.report(p, x.cycleId);
                  }}
                >
                  <span className="sr-only">查看池期報表</span>
                  <div>
                    <span>
                      <MapPin size={13} /> {sites[x.site]}
                    </span>
                    <b>
                      <PondCode site={x.site} code={x.pond} />
                      <ArrowUpRight size={14} />
                    </b>
                  </div>
                  <div>
                    <span>{shortDate(x.first)} 起</span>
                    <b>{fmt(x.count)} 尾</b>
                  </div>
                </button>
              ))}
          </div>
        </>
      )}
    </section>
  );
}
