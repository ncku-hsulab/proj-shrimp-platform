import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { clamp } from "./picker/position";
import "./ratio-bar.css";

export type RatioPart = { label: string; name: string; value: string };

// Shares of a whole, set by dragging the end of a part. What is left stays
// empty, because an incomplete count is a valid reading. Fields beside the bar
// still take exact values.
export function RatioBar({
  parts,
  onValueChange,
}: {
  parts: RatioPart[];
  onValueChange: (index: number, value: string) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const grip = useRef<{ id: number; index: number; from: number; base: number } | null>(null);
  const [dragging, drag] = useState<number>();
  const values = parts.map((p) => clamp(Number(p.value) || 0, 0, 100));
  const total = values.reduce((sum, v) => sum + v, 0);
  const most = (i: number) => Math.max(0, Math.floor(100 - (total - values[i]!)));
  const locked = () => !!track.current?.closest("fieldset:disabled");
  function set(index: number, next: number) {
    const value = String(clamp(Math.round(next), 0, Math.max(most(index), values[index]!)));
    if (value !== parts[index]!.value) onValueChange(index, value);
  }
  const at = (e: PointerEvent<HTMLElement>) => {
    const box = track.current!.getBoundingClientRect();
    return ((e.clientX - box.left) / box.width) * 100;
  };
  function start(e: PointerEvent<HTMLElement>, index: number, jump: boolean) {
    if (!e.isPrimary || e.button !== 0 || locked()) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const from = at(e);
    grip.current = { id: e.pointerId, index, from, base: jump ? from : values[index]! };
    drag(index);
    if (jump) set(index, from);
  }
  const events = {
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const held = grip.current;
      if (held?.id !== e.pointerId) return;
      const moved = at(e) - held.from;
      if (moved) set(held.index, held.base + moved);
    },
    onPointerUp: release,
    onPointerCancel: release,
    onLostPointerCapture: release,
  };
  function release(e: PointerEvent<HTMLElement>) {
    if (grip.current?.id !== e.pointerId) return;
    grip.current = null;
    drag(undefined);
  }
  const single = parts.length === 1;
  return (
    <div
      ref={track}
      className="ratio-bar"
      data-single={single || undefined}
      onPointerDown={single ? (e) => start(e, 0, true) : undefined}
      {...events}
    >
      <div className="ratio-fill">
        {parts.map((part, i) => (
          <span key={i} style={{ width: values[i] + "%" }}>
            {!single && values[i]! >= 12 && part.label}
          </span>
        ))}
      </div>
      {parts.map((part, i) => {
        const end = values.slice(0, i + 1).reduce((sum, v) => sum + v, 0);
        const stuck = !values[i] && !most(i);
        return (
          <i
            key={i}
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- One track holds several linked ends.
            role="slider"
            tabIndex={stuck ? -1 : 0}
            aria-label={part.name}
            aria-valuemin={0}
            aria-valuemax={Math.max(most(i), values[i]!)}
            aria-valuenow={values[i]}
            aria-valuetext={part.value ? part.value + "%" : "未填"}
            data-stuck={stuck || undefined}
            data-dragging={dragging === i || undefined}
            style={{ "--at": Math.min(end, 100) + "%" } as CSSProperties}
            onPointerDown={(e) => start(e, i, false)}
            onKeyDown={(e) => {
              const steps: Record<string, number> = {
                ArrowRight: 1,
                ArrowUp: 1,
                ArrowLeft: -1,
                ArrowDown: -1,
                PageUp: 10,
                PageDown: -10,
                Home: -100,
                End: 100,
              };
              if (!Object.hasOwn(steps, e.key) || e.ctrlKey || e.metaKey || e.altKey || locked())
                return;
              e.preventDefault();
              set(i, values[i]! + steps[e.key]!);
            }}
          />
        );
      })}
    </div>
  );
}
