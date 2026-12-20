import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { Segments } from "./Segments";
import "./step-pages.css";

// Native momentum and snap points keep the gesture interruptible. Only the
// settled step is in the tab order. Do not intercept wheel, vertical or back gestures.
export function StepPages<T extends string>({
  name,
  items,
  value,
  choose,
  children,
}: {
  name: string;
  items: readonly { value: T; label: ReactNode }[];
  value: T;
  choose: (v: T) => void;
  children: (v: T) => ReactNode;
}) {
  const rail = useRef<HTMLDivElement>(null);
  const index = Math.max(
    0,
    items.findIndex((item) => item.value === value),
  );
  const mounted = useRef(false);
  // Browsers also dispatch scrollend when snapping after a viewport resize.
  // Only a human gesture can change the selected step via scrolling.
  const gesture = useRef(false);
  const reduce = useReducedMotion();
  useLayoutEffect(() => {
    const el = rail.current;
    if (!el) return;
    const align = (animate: boolean) =>
      el.scrollTo({
        left: index * el.clientWidth,
        behavior: animate && !reduce ? "smooth" : "instant",
      });
    gesture.current = false;
    align(mounted.current);
    mounted.current = true;
    let last = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (last !== el.clientWidth) {
        gesture.current = false;
        last = el.clientWidth;
        align(false);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [index, reduce]);
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    let timer = 0;
    const sync = () => {
      if (!gesture.current || !el.clientWidth) return;
      const pos = el.scrollLeft / el.clientWidth;
      const next = items[Math.round(pos)]?.value;
      if (next && Math.abs(pos - Math.round(pos)) < 0.015) {
        gesture.current = false;
        if (next !== value) choose(next);
      }
    };
    const delayed = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(sync, 130);
    };
    const swipe = () => {
      gesture.current = true;
    };
    const wheel = (event: WheelEvent) => {
      if (event.deltaX || event.shiftKey) swipe();
    };
    const arrow = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") swipe();
    };
    el.addEventListener("touchmove", swipe, { passive: true });
    el.addEventListener("wheel", wheel, { passive: true });
    el.addEventListener("keydown", arrow);
    el.addEventListener("scroll", delayed, { passive: true });
    el.addEventListener("scrollend", sync);
    return () => {
      window.clearTimeout(timer);
      el.removeEventListener("touchmove", swipe);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("keydown", arrow);
      el.removeEventListener("scroll", delayed);
      el.removeEventListener("scrollend", sync);
    };
  }, [choose, items, value]);
  return (
    <div className="step-pages">
      <Segments indicator="capsule" name={name} items={items} value={value} choose={choose} />
      <div ref={rail} className="step-track">
        {items.map((option, i) => (
          <div
            key={option.value}
            inert={index !== i}
            aria-hidden={index !== i}
            className="step-content"
          >
            {children(option.value)}
          </div>
        ))}
      </div>
    </div>
  );
}
