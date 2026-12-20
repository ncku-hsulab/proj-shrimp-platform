import { type CSSProperties } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatTime, localInput, shortDate } from "@/lib/time";
import { useRulerInput } from "./useRulerInput";
import { useTimeline, dayMs, dayStart, earliest, windowEnd } from "./timeline";

const periods = {
  7: { count: 168, interval: 24 },
  30: { count: 120, interval: 20 },
  180: { count: 180, interval: 30 },
} as const;
export type WindowDays = keyof typeof periods;
type TrackProps = {
  range: WindowDays;
  end: number;
  latest: number;
  pan: (end: number) => void;
  at: number;
  onStart: () => number;
  onJump: (instant: Date) => void;
};
export function TimeTrack(props: TrackProps) {
  const { range, end, at, latest } = props;
  const { count, interval } = periods[range];
  const span = dayMs * range;
  const unit = span / count;
  const start = end - span;
  const { data, isError } = useTimeline();
  const { input, handlers, draft, hover, scrub, atStep, commit, reset, move, page } = useRulerInput(
    { ...props, count, unit },
  );
  const value = draft ?? Math.max(0, Math.min(count, Math.round((at - start) / unit)));
  const cursor = draft ?? hover;
  const date = localInput(atStep(cursor ?? value)).slice(0, 10);
  const reading = data?.get(date);
  const marks = Array.from({ length: count + 1 }, (_, i) => i);
  const first = dayStart(localInput(new Date(start)).slice(0, 10));
  const present = end === latest;
  const lastDay = data?.keys().next().value;
  const recent = lastDay && dayStart(lastDay) + dayMs <= start ? lastDay : undefined;
  const outside = draft === undefined && (at < start || at > end);
  return (
    <div className="timeline-line">
      <button
        className="time-pan"
        aria-label="向前平移時間軸"
        disabled={start <= earliest}
        onClick={() => move(-page)}
      >
        <ChevronLeft size={15} />
      </button>
      <div
        className="ruler-track"
        style={{ "--hour": value / count, "--cursor": (cursor ?? value) / count } as CSSProperties}
      >
        {recent && cursor === undefined && (
          <button
            className="time-latest"
            type="button"
            onClick={() => props.pan(windowEnd(dayStart(recent), span / 2, span, latest))}
          >
            最近紀錄 {recent.replaceAll("-", "/")} <ChevronLeft size={12} />
          </button>
        )}
        <div className="ruler-activity" aria-hidden>
          {Array.from({ length: range + 1 }, (_, i) => {
            const t = first + i * dayMs;
            const row = data?.get(localInput(new Date(t)).slice(0, 10));
            if (!row || t > end) return null;
            const left = Math.max(0, t - start);
            const width = Math.min(span, t + dayMs - start) - left;
            return (
              <i
                key={row.day}
                data-event={!!row.eventCount || undefined}
                style={{
                  left: (left / span) * 100 + "%",
                  width: (width / span) * 100 + "%",
                  height: Math.min(10, 3 + Math.log2(row.sourceCount + row.eventCount)),
                }}
              />
            );
          })}
        </div>
        <div className="ruler-ticks" aria-hidden>
          {marks.map((i) => (
            <i
              key={i}
              data-day={i % interval === 0 || undefined}
              data-center={i === interval * 3 || undefined}
              data-past={i <= value || undefined}
            >
              {i % interval === 0 && (
                <span>{i === count && present ? "現在" : shortDate(localInput(atStep(i)))}</span>
              )}
            </i>
          ))}
        </div>
        <input
          ref={input}
          aria-label={"回看 " + range + " 天，拖曳定位，滾輪或 PageUp、PageDown 平移"}
          type="range"
          min={0}
          max={count}
          step={1}
          value={value}
          aria-valuetext={formatTime(
            (draft === undefined && !outside ? new Date(at) : atStep(value)).toISOString(),
          )}
          {...handlers}
          onChange={(e) => scrub(e.target.valueAsNumber)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit(value);
            if (e.key === "Escape") reset();
            if (e.key === "PageUp" || e.key === "PageDown") {
              e.preventDefault();
              move(e.key === "PageUp" ? -page : page);
            }
          }}
        />
        {!outside && <span className="tick-index" aria-hidden />}
        {cursor !== undefined && (
          <span className="tick-tag" aria-hidden>
            {date}　{localInput(atStep(cursor)).slice(11)}
            <small>
              {reading
                ? [
                    reading.eventCount && "場務 " + reading.eventCount + " 筆",
                    reading.sourceCount && "歷史 " + reading.sourceCount + " 筆",
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : data
                  ? "當日無紀錄"
                  : isError
                    ? "紀錄讀取失敗"
                    : "讀取中"}
            </small>
          </span>
        )}
      </div>
      <button
        className="time-pan"
        aria-label="向後平移時間軸"
        disabled={present}
        onClick={() => move(page)}
      >
        <ChevronRight size={15} />
      </button>
    </div>
  );
}
