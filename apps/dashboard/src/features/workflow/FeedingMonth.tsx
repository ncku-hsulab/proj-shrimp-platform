import { useQuery } from "@tanstack/react-query";
import { Field } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { Empty, Loading, Problem } from "@/components/States";
import type { Pond } from "@/api/types";
import { FeedCalendar } from "@/features/reports/FeedCalendar";
import { reportData } from "@/features/reports/reportData";
import { eligiblePond, type Scope } from "@/lib/workflow";

// The calendar and report read the same cycle, month and originals. Entry
// controls are only available here, for a currently occupied cycle.
function Calendar({ pond, month }: { pond: Pond; month: string }) {
  const { queries } = useApp();
  const query = useQuery(queries.pond(pond.site, pond.code, { cycle: pond.cycleId, month }));
  const detail = reportData(query);
  const cycle = detail?.cycles.find((c) => c.id === pond.cycleId);
  if (query.error && !detail)
    return <Problem error={query.error} retry={() => void query.refetch()} />;
  if (!detail) return <Loading label="讀取投料月曆" />;
  if (!cycle || detail.current !== cycle.id) return <Empty title="請重新選擇池期" />;
  return (
    <>
      {query.error && <Problem error={query.error} retry={() => void query.refetch()} />}
      <FeedCalendar
        pond={pond}
        month={month}
        cycle={cycle}
        feeding={detail.metrics.feeding}
        stale={!!query.error}
      />
    </>
  );
}
export default function FeedingMonth({ ponds, stage }: { ponds: Pond[]; stage: Scope }) {
  const { board, site, selected, select } = useApp();
  const current = board.now.slice(0, 7);
  const [month, setMonth] = useWorkspaceState("feedMonth/" + site + "/" + stage, current);
  const choices = ponds.filter((p) => eligiblePond(p, "feed") && p.cycleId);
  const pond = choices.find((p) => p.code === selected.code) ?? choices[0];
  if (!pond) return <Empty title="沒有可投料的池位" />;
  const first = pond.openedAt?.slice(0, 7) ?? "1900-01";
  return (
    <>
      <div className="feed-month-fields">
        <Field label="池位">
          <select value={pond.code} onChange={(e) => select(site, e.target.value)}>
            {choices.map((p) => (
              <option key={p.code}>{p.code}</option>
            ))}
          </select>
        </Field>
        <Field label="作業月份">
          <input
            type="month"
            min={first}
            max={current}
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
        </Field>
      </div>
      {!month || month < first || month > current || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? (
        <Empty title="請選擇在養月份" detail={first + " 至 " + current} />
      ) : (
        <Calendar key={pond.cycleId + "/" + month} pond={pond} month={month} />
      )}
    </>
  );
}
