import { useRef, useState, type CSSProperties } from "react";
import { History, ArrowUpRight } from "lucide-react";
import { useApp } from "@/app/context";
import { useJump } from "@/hooks/useJump";
import { formatTime, localInput, shortDate } from "@/lib/time";

const periods = {
  7: { count: 168, interval: 24, unit: 3600_000 },
  30: { count: 120, interval: 20, unit: 6 * 3600_000 },
  180: { count: 180, interval: 30, unit: 86400_000 },
} as const;
export type WindowDays = keyof typeof periods;

type TrackProps = {
  range: WindowDays;
  // Keep the two ends fixed while dragging, even through a live revision.
  end: number;
  present?: boolean;
  at: number;
  onStart?: () => void;
  onJump: (instant: Date) => void;
};

export function TimeTrack({ range, end, at, onStart, onJump, present = true }: TrackProps) {
  const { count, interval, unit } = periods[range];
  const [draft, scrub] = useState<number>();
  const [hover, point] = useState<number>();
  const dragging = useRef(false);
  const nearest = Math.max(0, Math.min(count, count - Math.round((end - at) / unit)));
  const value = draft ?? nearest;
  const cursor = draft ?? hover;
  const time = (i: number) => new Date(end - (count - i) * unit);
  const marks = Array.from({ length: count + 1 }, (_, i) => i);
  function commit(step: number) {
    dragging.current = false;
    scrub(undefined);
    point(undefined);
    onJump(time(step));
  }
  return (
    <div
      className="ruler-track"
      style={{ "--hour": value / count, "--cursor": (cursor ?? value) / count } as CSSProperties}
    >
      <div className="ruler-ticks" aria-hidden="true">
        {marks.map((i) => (
          <i
            key={i}
            data-day={i % interval === 0 || undefined}
            data-center={i === interval * 3 || undefined}
            data-past={i <= value || undefined}
          >
            {i % interval === 0 && (
              <span>{i === count && present ? "現在" : shortDate(localInput(time(i)))}</span>
            )}
          </i>
        ))}
      </div>
      <input
        aria-label={"回看近 " + range + " 天，滑動放開或按 Enter 定位"}
        type="range"
        min={0}
        max={count}
        step={1}
        value={value}
        aria-valuetext={formatTime(new Date(draft === undefined ? at : time(value)).toISOString())}
        onFocus={() => {
          if (!dragging.current) onStart?.();
        }}
        onPointerDown={(e) => {
          onStart?.();
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          point(undefined);
        }}
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse" || e.buttons) return;
          const bounds = e.currentTarget.getBoundingClientRect();
          point(
            Math.max(
              0,
              Math.min(count, Math.round((count * (e.clientX - bounds.left)) / bounds.width)),
            ),
          );
        }}
        onPointerLeave={() => point(undefined)}
        onPointerCancel={() => {
          dragging.current = false;
          scrub(undefined);
          point(undefined);
        }}
        onPointerUp={(e) => {
          if (dragging.current) commit(e.currentTarget.valueAsNumber);
        }}
        onChange={(e) => {
          scrub(e.target.valueAsNumber);
          point(undefined);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit(value);
          if (e.key === "Escape") {
            scrub(undefined);
            point(undefined);
          }
        }}
        onBlur={() => {
          if (!dragging.current) scrub(undefined);
        }}
      />
      <span className="tick-index" aria-hidden="true" />
      {cursor !== undefined && (
        <span className="tick-tag" aria-hidden="true">
          {formatTime(time(cursor).toISOString())}
        </span>
      )}
    </div>
  );
}

export function Ruler() {
  const { selected } = useApp();
  const jump = useJump();
  // A tablet can stay on the map for an entire shift. Anchor the ruler at
  // the start of each interaction, never mid-drag or on every render.
  const [end, setEnd] = useState(Date.now);
  const open = (at: Date) => jump.snapshot(selected, at.toISOString());
  return (
    <div className="history-ruler">
      <button type="button" className="time-link" onClick={() => open(new Date())}>
        <History size={18} />
        <span>
          場域回看<small>近七天</small>
        </span>
        <ArrowUpRight size={14} aria-hidden="true" />
      </button>
      <TimeTrack range={7} end={end} at={end} onStart={() => setEnd(Date.now())} onJump={open} />
    </div>
  );
}
