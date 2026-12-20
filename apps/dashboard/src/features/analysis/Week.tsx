import { PondCode } from "@/components/PondCode";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { fmt } from "@/lib/farm";
import { dayCount, shortDate } from "@/lib/time";
import type { PondAnalysis, FeedDay } from "@/api/types";

export function offsetDate(date: string, days: number) {
  return new Date(Date.parse(date) + 86_400_000 * days).toISOString().slice(0, 10);
}
export function isDue(p: PondAnalysis, date: string) {
  return !p.routineAt || dayCount(p.routineAt, date) >= 7;
}
export function cell(day?: FeedDay) {
  if (!day) return { grade: "unknown", label: "未登記" };
  if (day.stopped) return { grade: "paused", label: "停餌" };
  if (day.offeredG === undefined || day.missingOffers || day.otherUnits)
    return { grade: "partial", label: "待核對" };
  return { grade: "filled", label: "實投 " + fmt(day.offeredG) + " g" };
}
export function Week({
  ponds,
  date,
  choose,
}: {
  ponds: PondAnalysis[];
  date: string;
  choose: (code: string) => void;
}) {
  const [due, filter] = useState(false);
  const list = ponds.filter((p) => isDue(p, date));
  const days = Array.from({ length: 7 }, (_, i) => offsetDate(date, i - 6));
  return (
    <>
      <div className="week-title">
        <div className="week-range">
          <h2>例行巡池</h2>
          <span>
            {shortDate(days[0])} – {shortDate(date)}
          </span>
        </div>
        <div className="week-legend">
          <span>
            每日投料<span className="week-amount">（g）</span>
          </span>
          {(["filled", "paused", "partial", "unknown"] as const).map((grade, i) => (
            <span className="week-cell" key={grade} data-grade={grade}>
              <i />
              {["實投", "停餌", "待核", "未記"][i]}
            </span>
          ))}
        </div>
        <button type="button" aria-pressed={due} onClick={() => filter(!due)}>
          待巡 {list.length}
        </button>
      </div>
      <div className="week-grid week-head">
        <span>池號</span>
        <span>最近例行</span>
        {days.map((d) => (
          <time dateTime={d} key={d}>
            <span className="week-month">{d.slice(5, 7)}/</span>
            {d.slice(-2)}
          </time>
        ))}
        <span />
      </div>
      {(due ? list : ponds).map((p) => (
        <button type="button" className="week-grid" key={p.cycleId} onClick={() => choose(p.pond)}>
          <strong>
            <PondCode code={p.pond} />
          </strong>
          <span data-due={isDue(p, date) || undefined}>
            {p.routineAt ? shortDate(p.routineAt) : "未登記"}
          </span>
          {days.map((d) => {
            const reading = p.feeding.find((f) => f.date === d);
            const { grade, label } = cell(reading);
            return (
              <span
                key={d}
                className="week-cell"
                data-grade={grade}
                title={shortDate(d) + " " + label}
              >
                <i />
                {grade === "filled" && (
                  <span className="week-amount" aria-hidden>
                    {fmt(reading?.offeredG)}
                  </span>
                )}
                <span className="sr-only">{shortDate(d) + " " + label}</span>
              </span>
            );
          })}
          <ChevronRight size={15} />
        </button>
      ))}
      {due && !list.length && <p className="week-empty">近七天各池都有例行巡檢。</p>}
      <p className="fine">近七天未登記例行水質的池位列為待巡。複測與感測讀值分開看。</p>
    </>
  );
}
