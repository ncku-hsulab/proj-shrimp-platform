import { useEffect, useRef, useState, type PointerEvent } from "react";
import { dayMs, windowEnd } from "./timeline";

type Gesture = { id: number; x: number; end: number; pan: boolean };
type Options = {
  end: number;
  latest: number;
  count: number;
  unit: number;
  pan: (until: number) => void;
  onStart?: () => void;
  onJump: (at: Date) => void;
};
export function useRulerInput({ end, latest, count, unit, pan, onStart, onJump }: Options) {
  const input = useRef<HTMLInputElement>(null);
  const drag = useRef<Gesture | null>(null);
  const [draft, scrub] = useState<number>();
  const [hover, point] = useState<number>();
  const span = count * unit;
  const atStep = (step: number) => new Date(end - (count - step) * unit);
  function reset() {
    drag.current = null;
    scrub(undefined);
    point(undefined);
  }
  function commit(step: number) {
    reset();
    onJump(atStep(step));
  }
  function stepAt(e: PointerEvent<HTMLInputElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(count, Math.round(((e.clientX - r.left) / r.width) * count)));
  }
  function move(amount: number) {
    reset();
    pan(windowEnd(end, amount, span, latest));
  }
  // Accumulate high-resolution trackpad deltas between paints.
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    let position = end;
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey || drag.current || !el) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : -e.deltaY;
      if (!delta) return;
      e.preventDefault();
      const px = delta * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1);
      position = windowEnd(position, (span * px) / Math.max(260, el.clientWidth), span, latest);
      point(undefined);
      scrub(undefined);
      pan(position);
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [end, latest, pan, span]);
  const handlers = {
    onFocus: () => {
      if (!drag.current) onStart?.();
    },
    onPointerDown(e: PointerEvent<HTMLInputElement>) {
      if (e.button !== 0 || !e.isPrimary) return;
      e.preventDefault();
      onStart?.();
      const el = e.currentTarget;
      const panning =
        e.shiftKey ||
        (e.pointerType === "touch" &&
          e.clientY - el.getBoundingClientRect().top > el.clientHeight * 0.5);
      drag.current = { id: e.pointerId, x: e.clientX, end, pan: panning };
      el.focus({ preventScroll: true });
      el.setPointerCapture(e.pointerId);
      point(undefined);
      scrub(panning ? undefined : stepAt(e));
    },
    onPointerMove(e: PointerEvent<HTMLInputElement>) {
      const g = drag.current;
      if (!g) {
        if (e.pointerType === "mouse" && !e.buttons) point(stepAt(e));
        return;
      }
      if (g.id !== e.pointerId) return;
      if (g.pan)
        pan(
          windowEnd(g.end, ((g.x - e.clientX) / e.currentTarget.clientWidth) * span, span, latest),
        );
      else scrub(stepAt(e));
    },
    onPointerUp(e: PointerEvent<HTMLInputElement>) {
      const g = drag.current;
      if (!g || g.id !== e.pointerId) return;
      if (g.pan && Math.abs(g.x - e.clientX) > 4) reset();
      else commit(stepAt(e));
    },
    onPointerCancel: reset,
    onLostPointerCapture: () => {
      if (drag.current) reset();
    },
    onPointerLeave: () => point(undefined),
    onBlur: reset,
  };
  return {
    input,
    handlers,
    hover,
    draft,
    scrub,
    atStep,
    move,
    commit,
    reset,
    page: Math.max(dayMs, span / 2),
  };
}
