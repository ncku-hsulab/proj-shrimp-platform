import { ChevronRight } from "lucide-react";
import { Button } from "@ui";
import type { Cycle, FeedDay, Metrics, Pond } from "@/api/types";
import { Empty } from "@/components/States";
import { fmt } from "@/lib/farm";
import { FeedCalendar } from "./FeedCalendar";
import "./feedingReport.css";

type Props = {
  m: Metrics;
  pond: Pond;
  cycle: Cycle;
  latest: string;
  stale: boolean;
  chooseMonth: (value: string) => void;
};

// Start with the last active month even when it has no entries yet. The detail
// API groups overnight meals by work day, so use its date instead of timestamps.
function groupedDays(days: FeedDay[], latest: string) {
  const groups = new Map<string, FeedDay[]>([[latest, []]]);
  for (const day of days) {
    const month = day.date.slice(0, 7);
    const group = groups.get(month);
    if (group) group.push(day);
    else groups.set(month, [day]);
  }
  return [...groups]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, group]) => {
      // Zero is a known amount. A whole month of missing or non-weight units isn't.
      let grams: number | undefined;
      for (const day of group) {
        if (day.offeredG !== undefined) grams = (grams ?? 0) + day.offeredG;
      }
      return {
        month,
        grams,
        count: group.length,
        stopped: group.filter((day) => day.stopped).length,
        partial: group.some((day) => day.missingOffers || day.otherUnits),
      };
    });
}

export function FeedingReport({ m, pond, cycle, latest, stale, chooseMonth }: Props) {
  if (m.month) {
    return (
      <>
        <FeedCalendar
          key={cycle.id + "/" + m.month}
          month={m.month}
          cycle={cycle}
          pond={pond}
          feeding={m.feeding}
          stale={stale}
        />
        <div className="no-calendar">
          <Empty title="這個月沒有在養或投料紀錄" />
          <Button onClick={() => chooseMonth("")}>查看整期投餵</Button>
        </div>
      </>
    );
  }

  const months = groupedDays(m.feeding, latest);
  const peak = Math.max(...months.map(({ grams }) => grams ?? 0));
  return (
    <section className="feeding-months" aria-label="每月投餵">
      <div className="section-head wrap">
        <h2>每月投餵</h2>
        <span className="fine">實投重量 · g</span>
      </div>
      <ul>
        {months.map(({ month, grams, count, stopped, partial }) => (
          <li key={month}>
            <button type="button" onClick={() => chooseMonth(month)}>
              <span>
                <time dateTime={month}>{month}</time>
                <small>
                  {count ? "已記 " + count + " 天" : "尚未登記"}
                  {stopped > 0 && " · 停餌 " + stopped + " 天"}
                </small>
              </span>
              <span className="feeding-scale" aria-hidden>
                <i style={{ width: peak ? ((grams ?? 0) / peak) * 100 + "%" : 0 }} />
              </span>
              <strong>
                {fmt(grams, 3)}
                {partial && "*"}
              </strong>
              <ChevronRight size={17} className="muted no-print" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {months.some((m) => m.partial) && (
        <p className="fine">* 僅含已知克數，實投未填或其他單位另計。</p>
      )}
    </section>
  );
}
