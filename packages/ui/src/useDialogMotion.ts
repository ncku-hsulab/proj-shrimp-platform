import { useEffect, useRef, useSyncExternalStore, type PointerEvent } from "react";
import { useDialogOrigin, type DialogOrigin } from "./useDialogOrigin";
import { animate, useMotionValue, usePresence, useReducedMotion, useTransform } from "motion/react";

const bottom = "(max-width:539px), (max-width:600px) and (min-height:541px)";
const side = "(min-width:761px)";
function subscribe(update: () => void) {
  const queries = [bottom, side].map((q) => window.matchMedia(q));
  queries.forEach((q) => q.addEventListener("change", update));
  return () => queries.forEach((q) => q.removeEventListener("change", update));
}
function layout() {
  return window.matchMedia(bottom).matches
    ? "bottom"
    : window.matchMedia(side).matches
      ? "wide"
      : "center";
}
const center = () => "center" as const;

// One coordinate drives the sheet and its separate backdrop. 0 is fully
// presented, 1 is offscreen. Keeping it relative lets the panel resize.
export function useDialogMotion(
  drawer: boolean,
  dismiss: () => void,
  busy?: boolean,
  origin?: DialogOrigin,
  search = false,
) {
  const screen = useSyncExternalStore(subscribe, layout, center);
  const sheet = !search && screen === "bottom";
  const rail = drawer && screen === "wide";
  const reduced = useReducedMotion();
  const [present, remove] = usePresence();
  const offset = useMotionValue(1);
  const panel = useRef<HTMLDivElement>(null);
  useDialogOrigin(panel, origin, sheet && !reduced);
  const drag = useRef<{ id: number; y: number; height: number; start: number } | null>(null);
  const scrim = useTransform(offset, [0, 1], [1, 0]);
  const opacity = useTransform(offset, (n) => ((sheet || rail) && !reduced ? 1 : 1 - n));
  const transform = useTransform(offset, (n) => {
    if (reduced || !n) return "none";
    if (sheet) return "translate3d(0,calc(" + n + " * var(--sheet-travel, 102%)),0)";
    if (rail) return "translate3d(" + n * 102 + "%,0,0)";
    return "translateY(" + (search ? -20 : 18) * n + "px) scale(" + (1 - n * 0.035) + ")";
  });
  useEffect(() => {
    const remaining = 1 - offset.get();
    const moving = sheet || rail;
    const duration = reduced
      ? 0.1
      : present
        ? moving
          ? 0.38
          : 0.32
        : moving
          ? Math.max(0.14, 0.32 * remaining)
          : 0.18;
    const start = () =>
      animate(offset, present ? 0 : 1, {
        duration,
        ease: present
          ? moving
            ? [0.22, 0.93, 0.28, 1]
            : [0.24, 0.65, 0.28, 1]
          : remaining < 0.96
            ? [0.16, 0.44, 0.44, 1]
            : [0.32, 0.04, 0.44, 1],
        onComplete: () => {
          if (!present) remove?.();
        },
      });
    // Let the browser lay out the first frame of a cold, lazy-loaded form
    // before the entrance clock starts. Never delay dismissal or a drag.
    if (!present || reduced || offset.get() !== 1) {
      const controls = start();
      return () => controls.stop();
    }
    const frame = requestAnimationFrame(() => {
      if (!drag.current) start();
    });
    return () => {
      cancelAnimationFrame(frame);
      offset.stop();
    };
  }, [offset, present, reduced, remove, rail, sheet]);

  function restore() {
    if (!present) return;
    if (reduced) offset.jump(0);
    else
      void animate(offset, 0, {
        type: "spring",
        stiffness: 490,
        damping: 41,
        velocity: 0,
        restDelta: 0.0005,
      });
  }
  function cancel(e: PointerEvent) {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    restore();
  }
  const handle = sheet
    ? {
        onPointerDown(e: PointerEvent<HTMLElement>) {
          if (busy || !present || !e.isPrimary || e.button !== 0 || !panel.current) return;
          if (e.target instanceof Element && e.target.closest("button,a,input")) return;
          const height =
            Number.parseFloat(panel.current.style.getPropertyValue("--sheet-travel")) ||
            panel.current.getBoundingClientRect().height;
          e.currentTarget.setPointerCapture(e.pointerId);
          offset.stop();
          drag.current = { id: e.pointerId, y: e.clientY, height, start: offset.get() };
        },
        onPointerMove(e: PointerEvent<HTMLElement>) {
          const d = drag.current;
          if (d?.id !== e.pointerId || !present) return;
          offset.set(Math.min(1, Math.max(0, d.start + (e.clientY - d.y) / d.height)));
        },
        onPointerUp(e: PointerEvent<HTMLElement>) {
          const d = drag.current;
          if (d?.id !== e.pointerId || !present) return;
          drag.current = null;
          const distance = e.clientY - d.y;
          const flick = distance > 30 && offset.getVelocity() * d.height > 600;
          if (!busy && (distance > Math.min(110, d.height * 0.24) || flick)) dismiss();
          else restore();
        },
        onLostPointerCapture: cancel,
        onPointerCancel: cancel,
      }
    : undefined;
  return {
    panel,
    sheet,
    handle,
    scrim,
    style: { opacity, transform, "--fold": origin ? offset : undefined },
  };
}
