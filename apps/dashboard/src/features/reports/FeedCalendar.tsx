import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Button } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { collectEvents } from "@/api/export";
import type { Cycle, FeedDay, Pond } from "@/api/types";
import { fmt, writable } from "@/lib/farm";
import { today } from "@/lib/time";
import { Problem, Loading } from "@/components/States";
import { EventLine } from "@/features/ledger/EventLine";
import { calendarDates, dayMark } from "./calendar";
import { eventDay, eventFilter } from "./snapshot";
import { reportData } from "./reportData";
import "./calendar.css";

interface Props {
  pond: Pond;
  cycle: Cycle;
  month: string;
  feeding: FeedDay[];
  stale: boolean;
}
export function FeedCalendar({ pond, cycle, month, feeding, stale }: Props) {
  const { queries, api, user, area, edit } = useApp();
  const { site, code } = pond;
  const [date, select] = useWorkspaceState(
    ["reportDay", site, code, cycle.id, month].join("/"),
    "",
  );
  const report = useQuery(queries.month(site, month));
  const data = reportData(report);
  const row = data?.rows.find((v) => v.cycle.id === cycle.id && v.pond === code);
  const { dates, offset } = calendarDates(month);
  const active = new Set(row?.activeDates);
  const days = new Map(feeding.map((item) => [item.date, item]));
  const target = days.get(date);
  // The summary is enough to render the month. Load original entries only on demand.
  const originals = useQuery({
    queryKey: ["pond", site, code, { cycle: cycle.id, month, part: "feed" }],
    queryFn: ({ signal }) =>
      collectEvents(api, { ...eventFilter(pond, cycle.id, month), kind: "feed" }, signal),
    enabled: !!date,
  });
  const events = originals.data?.filter((e) => !e.replacedBy && eventDay(e) === date);
  const shift = site === "annan";
  const canAdd =
    area === "work" &&
    !stale &&
    active.has(date) &&
    date <= today() &&
    pond.status === "active" &&
    !cycle.closedAt &&
    pond.cycleId === cycle.id &&
    writable(user, site) &&
    events &&
    !originals.error &&
    !report.error &&
    (shift || (!target && !events.length));
  if (!data)
    return report.error ? (
      <Problem error={report.error} retry={() => void report.refetch()} />
    ) : (
      <Loading label="核對在養日期" />
    );
  if (!row && !feeding.length) return null;
  return (
    <section className="feed-calendar" aria-label="投料月曆">
      <div className="section-head wrap">
        <h2>投料月曆</h2>
        <span className="fine">
          {month} · 實投 g{row && " · " + row.missingFeedDays + " 天未記"}
        </span>
      </div>
      {report.error && <Problem error={report.error} retry={() => void report.refetch()} />}
      <div className="calendar-days">
        {Array.from("日一二三四五六").map((key) => (
          <span key={key}>{key}</span>
        ))}
        {dates.map((day, i) => {
          const item = days.get(day);
          const mark = dayMark(item, active.has(day));
          return (
            <button
              type="button"
              key={day}
              data-day={day}
              data-state={mark.state}
              style={!i ? { gridColumnStart: offset + 1 } : undefined}
              aria-current={day === today() ? "date" : undefined}
              disabled={mark.state === "outside"}
              aria-pressed={day === date}
              title={day + " · " + mark.description}
              onClick={() => select(date === day ? "" : day)}
            >
              <time dateTime={day}>{i + 1}</time>
              <span>{mark.label}</span>
              <span className="sr-only">
                {day} · {mark.description}
              </span>
            </button>
          );
        })}
      </div>
      <p className="fine">
        選擇日期查看原單。{shift ? "跨夜餵食按作業日歸月。" : "每日一筆，變更請更正原單。"}
        {feeding.some((d) => d.missingOffers || d.otherUnits) &&
          " * 僅含已知克數，請核對未填或其他單位。"}
      </p>
      {date && (
        <div className="calendar-detail no-print">
          <div className="split wrap">
            <h3>
              {date} · {dayMark(target, active.has(date)).description}
            </h3>
            {canAdd && (
              <Button size="sm" onClick={() => edit({ pond, kind: "feed", feedDay: date })}>
                <Plus size={15} />
                {shift ? "新增餐次" : "補登日總量"}
              </Button>
            )}
          </div>
          {target && (
            <p className="fine">
              {shift ? target.meals + " 餐 · " : ""}計畫 {fmt(target.plannedG, 3)} g · 殘餌{" "}
              {fmt(target.residualG, 3)} g
            </p>
          )}
          {originals.isPending ? (
            <Loading label="載入原單" />
          ) : originals.error ? (
            <Problem error={originals.error} retry={() => void originals.refetch()} />
          ) : (
            events?.map((e) => <EventLine key={e.id} event={e} compact />)
          )}
        </div>
      )}
    </section>
  );
}
