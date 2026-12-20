import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useReducedMotion } from "motion/react";
import { calendarDates } from "@/features/reports/calendar";
import { fmt } from "@/lib/farm";
import { useCompact } from "@/hooks/useCompact";
import type { Day } from "./timeline";

const weekdays = Array.from("日一二三四五六");

export function JournalCalendar({ month, days }: { month: string; days: Day[] }) {
  const reduce = useReducedMotion();
  const compact = useCompact();
  const calendar = useRef<HTMLElement>(null);
  const [cursor, setCursor] = useState("");
  const [current, show] = useState(days[0].date);
  const { dates, offset } = calendarDates(month);
  const byDate = new Map(days.map((d) => [d.date, d]));
  const active = byDate.has(cursor) ? cursor : byDate.has(current) ? current : days[0].date;

  // Track the first visible group below the toolbar, without a scroll handler.
  // A jump near the end of the month may land before its target fits at the top.
  useEffect(() => {
    if (compact || !calendar.current) return;
    const top =
      calendar.current
        .closest(".journal-page")
        ?.querySelector(".diary-controls")
        ?.getBoundingClientRect().bottom ?? 0;
    const sections = days.map((d) => document.getElementById("journal-" + d.date));
    const observer = new IntersectionObserver(
      () => {
        const visible = sections.filter((node) => {
          if (!node) return false;
          const rect = node.getBoundingClientRect();
          return rect.top < window.innerHeight && rect.bottom > top + 12;
        });
        const first = visible.find((el) => el === document.activeElement) ?? visible[0];
        if (first) show(first.id.slice("journal-".length));
      },
      { rootMargin: "-" + (top + 12) + "px 0px 0px" },
    );
    for (const node of sections) if (node) observer.observe(node);
    return () => observer.disconnect();
  }, [compact, days]);

  // Treat the calendar as one tab stop. Direction keys skip dates without a target.
  function move(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const steps: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    let next = index;
    if (e.key === "Home") next = dates.indexOf(days[days.length - 1].date);
    else if (e.key === "End") next = dates.indexOf(days[0].date);
    else if (steps[e.key]) {
      next += steps[e.key];
      while (dates[next] && !byDate.has(dates[next])) next += Math.sign(steps[e.key]);
    } else return;
    e.preventDefault();
    if (!dates[next]) return;
    e.currentTarget.parentElement
      ?.querySelector<HTMLButtonElement>('[data-date="' + dates[next] + '"]')
      ?.focus();
  }
  function visit(date: string) {
    const target = document.getElementById("journal-" + date);
    show(date);
    setCursor(date);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "start", behavior: reduce ? "instant" : "smooth" });
  }
  return (
    <nav className="diary-calendar" aria-label="作業日曆" ref={calendar}>
      <div className="diary-caption">
        <h2>作業日曆</h2>
        {days.some((day) => day.notes.length > 0) && <span>有記事</span>}
      </div>
      <div className="diary-dates">
        {weekdays.map((d) => (
          <span key={d} aria-hidden>
            {d}
          </span>
        ))}
        {dates.map((date, i) => {
          const day = byDate.get(date);
          const style = i === 0 ? { gridColumnStart: offset + 1 } : undefined;
          if (!day)
            return (
              <button
                key={date}
                type="button"
                disabled
                style={style}
                aria-label={i + 1 + " 日，沒有紀錄"}
              >
                {i + 1}
              </button>
            );
          const label =
            i + 1 + " 日 · " + fmt(day.count) + " 筆作業 · " + day.notes.length + " 則記事";
          return (
            <button
              key={date}
              type="button"
              data-date={date}
              data-noted={!!day.notes.length || undefined}
              style={style}
              aria-label={label}
              aria-current={date === current ? "location" : undefined}
              aria-controls={"journal-" + date}
              title={label}
              tabIndex={date === active ? 0 : -1}
              onFocus={() => setCursor(date)}
              onKeyDown={(e) => move(e, i)}
              onClick={() => visit(date)}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <p>
        {days.length} 天 · {fmt(days.reduce((n, d) => n + d.count, 0))} 筆作業 ·{" "}
        {fmt(days.reduce((n, d) => n + d.notes.length, 0))} 則記事
      </p>
    </nav>
  );
}
