import { ChevronRight } from "lucide-react";
import type { Batch, Trace } from "@/api/types";
import { fmt } from "@/lib/farm";
import { ProfileHistory } from "./ProfileHistory";
export function BatchIdentity({ chosen, trace }: { chosen: Batch; trace?: Trace }) {
  return (
    <details className="trace-identity">
      <summary>
        <ChevronRight size={15} aria-hidden="true" />
        親本與批次識別{chosen.n5 ? " · 育苗" : ""}
      </summary>
      <dl className="trace-meta">
        {[
          ["家系", chosen.family],
          ["代數", chosen.generation],
          ["基因", chosen.genes],
          ["母蝦眼標", chosen.mother],
          ["父系／公蝦", chosen.father],
          ["產卵日", chosen.spawnDate],
          ["交配方式", chosen.method],
          ["起始階段", chosen.stage],
          ["原始識別", chosen.raw],
        ].map(([name, v]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{v || "—"}</dd>
          </div>
        ))}
      </dl>
      {trace?.profiles && trace.profiles.length > 1 && <ProfileHistory versions={trace.profiles} />}
      {trace && chosen.n5 ? (
        <div className="nursery-summary">
          <dl className="trace-meta">
            <div>
              <dt>N5 數量</dt>
              <dd>{fmt(chosen.n5)}</dd>
            </div>
            <div>
              <dt>安南留種</dt>
              <dd>{fmt(trace.retained)}</dd>
            </div>
            <div>
              <dt>花蓮送出</dt>
              <dd>{fmt(trace.sent)}</dd>
            </div>
            <div>
              <dt>育苗活存率</dt>
              <dd>
                {fmt(trace.survival)}
                {trace.survival !== undefined ? "%" : ""}
              </dd>
            </div>
          </dl>
          <p className="fine">
            {trace.survivalReason || "以安南留種與花蓮送出的合計除以 N5 數量。收方實收數另列。"}
          </p>
        </div>
      ) : null}
    </details>
  );
}
