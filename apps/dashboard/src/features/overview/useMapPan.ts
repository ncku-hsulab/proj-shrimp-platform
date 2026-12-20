import { useEffect, type RefObject } from "react";

// A drag never selects a pond, including at fit-to-screen scale.
// Only the enlarged view pans. Touch scrolling stays native.
export function useMapPan(frame: RefObject<HTMLDivElement | null>, canPan: boolean) {
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    let origin: { x: number; y: number; left: number; top: number; id: number } | undefined;
    let dragged = false;
    let hoverLeft = 0;
    let hoverTop = 0;
    function clearHover() {
      el?.removeAttribute("data-mouse");
    }
    function begin(e: PointerEvent) {
      clearHover();
      origin = undefined;
      // A second contact is a pinch, never a tap on either pond.
      dragged = !e.isPrimary;
      if (dragged || e.pointerType !== "mouse" || e.button !== 0 || !el) return;
      origin = {
        x: e.clientX,
        y: e.clientY,
        left: el.scrollLeft,
        top: el.scrollTop,
        id: e.pointerId,
      };
    }
    function move(e: PointerEvent) {
      if (!el || e.pointerType !== "mouse") return;
      // Gate CSS :hover on actual mouse motion. Touch can leave it stuck,
      // and the map can move underneath a stationary pointer during a pan.
      if (!e.buttons) {
        hoverLeft = el.scrollLeft;
        hoverTop = el.scrollTop;
        el.toggleAttribute("data-mouse", true);
        return;
      }
      if (!origin || e.pointerId !== origin.id || !(e.buttons & 1)) return;
      const dx = e.clientX - origin.x,
        dy = e.clientY - origin.y;
      if (!dragged && Math.hypot(dx, dy) < 5) return;
      if (!dragged) {
        el.setPointerCapture(e.pointerId);
        dragged = true;
      }
      if (canPan) el.scrollTo(origin.left - dx, origin.top - dy);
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
    const events = new AbortController();
    const { signal } = events;
    el.addEventListener("pointerdown", begin, { signal });
    el.addEventListener("pointermove", move, { signal });
    el.addEventListener("pointerup", end, { signal });
    el.addEventListener("pointercancel", end, { signal });
    // A scroll notification may arrive after a move hit-tested at the new
    // offset. Only clear the highlight if the map moved under the pointer.
    el.addEventListener(
      "scroll",
      () => {
        if (el.scrollLeft !== hoverLeft || el.scrollTop !== hoverTop) clearHover();
      },
      { signal, passive: true },
    );
    for (const type of ["pointerleave", "focusin", "keydown"]) {
      el.addEventListener(type, clearHover, { signal, passive: true });
    }
    el.addEventListener("click", click, { signal, capture: true });
    return () => {
      events.abort();
      clearHover();
    };
  }, [canPan, frame]);
}
