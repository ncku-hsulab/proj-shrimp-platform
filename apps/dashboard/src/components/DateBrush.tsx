import { useRef, type PointerEvent } from "react";
import type { WindowDays } from "./trendWindow";

type Props = { full: WindowDays; range: WindowDays; set: (next: WindowDays) => void };
const dayMs = 86400000;

// The labelled calendar buttons provide the same precise operation by keyboard.
export function DateBrush({ full, range, set }: Props) {
  const drag = useRef<{ key: keyof WindowDays; id: number } | null>(null);
  const first = Date.parse(full.start);
  const days = (Date.parse(full.end) - first) / dayMs;
  const position = (day: string) => (Date.parse(day) - first) / dayMs;
  const start = position(range.start),
    end = position(range.end);
  function adjust(e: PointerEvent<HTMLDivElement>) {
    const target = e.currentTarget;
    const bounds = target.getBoundingClientRect();
    const offset = Math.min(
      days,
      Math.max(0, Math.round(((e.clientX - bounds.left) * days) / bounds.width)),
    );
    if (e.type === "pointerdown") {
      if (e.button !== 0 || !e.isPrimary) return;
      target.setPointerCapture(e.pointerId);
      drag.current = { key: offset < (start + end) / 2 ? "start" : "end", id: e.pointerId };
    }
    if (!drag.current || drag.current.id !== e.pointerId) return;
    const key = drag.current.key;
    const index = key === "start" ? Math.min(offset, end) : Math.max(offset, start);
    const day = new Date(first + index * dayMs).toISOString().slice(0, 10);
    if (range[key] !== day) set({ ...range, [key]: day });
  }
  return (
    <div
      className="date-brush"
      title={"資料範圍 " + full.start + " 至 " + full.end}
      aria-hidden
      onPointerDown={adjust}
      onPointerMove={adjust}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
    >
      <i
        style={{
          clipPath: "inset(0 " + (1 - end / days) * 100 + "% 0 " + (start / days) * 100 + "%)",
        }}
      />
      <b style={{ left: (start / days) * 100 + "%" }} />
      <b style={{ left: (end / days) * 100 + "%" }} />
    </div>
  );
}
