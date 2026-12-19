import { useEffect, type RefObject } from "react";

// Keep native touch scrolling and page magnification. A mouse can pan the
// enlarged view without having to find the scroll bars at its edges.
export function useMapPan(frame: RefObject<HTMLDivElement | null>, enabled: boolean) {
  useEffect(() => {
    const el = frame.current;
    if (!el || !enabled) return;
    let origin: { x: number; y: number; left: number; top: number; id: number } | undefined;
    let dragged = false;
    function begin(e: PointerEvent) {
      if (e.pointerType !== "mouse" || e.button !== 0 || !el) return;
      dragged = false;
      origin = {
        x: e.clientX,
        y: e.clientY,
        left: el.scrollLeft,
        top: el.scrollTop,
        id: e.pointerId,
      };
    }
    function move(e: PointerEvent) {
      if (!el || !origin || e.pointerId !== origin.id || !(e.buttons & 1)) return;
      const dx = e.clientX - origin.x,
        dy = e.clientY - origin.y;
      if (!dragged && Math.hypot(dx, dy) < 5) return;
      if (!dragged) {
        el.setPointerCapture(e.pointerId);
        dragged = true;
      }
      el.scrollTo(origin.left - dx, origin.top - dy);
    }
    function end() {
      origin = undefined;
    }
    function click(e: MouseEvent) {
      if (dragged && e.detail > 0) {
        e.stopPropagation();
        dragged = false;
      }
    }
    el.addEventListener("pointerdown", begin);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("click", click, true);
    return () => {
      el.removeEventListener("pointerdown", begin);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
      el.removeEventListener("click", click, true);
    };
  }, [enabled, frame]);
}
