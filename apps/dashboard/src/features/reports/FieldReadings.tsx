import { ArrowUpRight } from "lucide-react";
import { useJump } from "@/hooks/useJump";
import { fmt } from "@/lib/farm";
import { formatTime } from "@/lib/time";
import { checkBasis, residual, weightBasis, type FieldNotes } from "./fieldNotes";
import "./fieldNotes.css";

type Props = FieldNotes & { pond: string; cycle: string };
export function FieldReadings({ individualMonths, checklists, pond, cycle }: Props) {
  const jump = useJump();
  return (
    <>
      {!!individualMonths?.length && (
        <section className="report-field" aria-label="逐尾秤重月統計">
          <h2>逐尾秤重月統計</h2>
          <p>{weightBasis}</p>
          <ul>
            {individualMonths.map((m) => (
              <li key={m.month} className="individual-month">
                <span>
                  <b>{m.month}</b>
                  <small>
                    {m.firstDate === m.lastDate
                      ? m.firstDate.slice(5)
                      : m.firstDate.slice(5) + " 至 " + m.lastDate.slice(5)}
                  </small>
                </span>
                <span>
                  實秤 {m.individuals} 尾
                  <small>
                    {m.readings} 筆 · 複秤 {m.readings - m.individuals} 筆
                  </small>
                </span>
                <span>
                  <strong>{fmt(m.meanWeightG, 3)}</strong> g／尾
                  <small>
                    {m.individuals === 1
                      ? "1 尾實測"
                      : fmt(m.minWeightG, 3) + " – " + fmt(m.maxWeightG, 3) + " g"}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!!checklists?.length && (
        <section
          className="report-field"
          aria-label={checklists.every((r) => r.paperId) ? "巡檢紙單" : "肥育巡檢"}
        >
          <h2>{checklists.every((r) => r.paperId) ? "巡檢紙單" : "肥育巡檢"}</h2>
          <p>{checkBasis}</p>
          <ul>
            {checklists.map(({ id, at, paperId, reading: r }) => (
              <li key={id} className="check-reading">
                <div>
                  <time dateTime={at}>
                    {at.slice(0, 4)}/{formatTime(at)}
                  </time>
                  <button
                    type="button"
                    className="inline-link"
                    onClick={() =>
                      jump.records({ site: "annan", pond, cycle, search: paperId || id })
                    }
                  >
                    {paperId
                      ? paperId.slice(0, 8).toUpperCase() + " · 第 " + (r.index + 1) + " 列"
                      : "手動登記"}{" "}
                    <ArrowUpRight size={14} />
                  </button>
                </div>
                <dl>
                  {[
                    ["在池", r.count],
                    ["母蝦", r.femaleCount],
                    ["公蝦", r.maleCount],
                    ["脫殼", r.molts],
                    ["死亡觀察", r.deaths],
                    ["殘餌 M", residual(r.residualM)],
                    ["殘餌 K", residual(r.residualK)],
                  ].map(([name, value]) => (
                    <div key={name}>
                      <dt>{name}</dt>
                      <dd>{value ?? "—"}</dd>
                    </div>
                  ))}
                </dl>
                {r.note && <p>{r.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
