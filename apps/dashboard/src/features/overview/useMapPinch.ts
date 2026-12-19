import { useLayoutEffect, useRef, type RefObject } from "react";

type Container = RefObject<HTMLDivElement | null>;
type Anchor = { u: number; v: number; x: number; y: number; zoom: number };
type Pinch = { x: number; y: number; span: number; anchor: Anchor };

export function limitZoom(value: number) {
  return Math.max(1, Math.min(4, value));
}
function pair(touches: TouchList, el: HTMLElement) {
  if (touches.length !== 2) return null;
  const a = touches.item(0);
  const b = touches.item(1);
  if (
    !a ||
    !b ||
    !(a.target instanceof Node) ||
    !(b.target instanceof Node) ||
    !el.contains(a.target) ||
    !el.contains(b.target)
  )
    return null;
  return {
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
    span: Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY),
  };
}

// During a pinch the compositor scales the rendered layer. Only the final
// dimensions reach Three.js. Preserve the point between the two fingers,
// including when the fitted diagram changes from centered to scrollable.
export function useMapPinch(
  frame: Container,
  surface: Container,
  zoom: number,
  setZoom: (value: number) => void,
  setZone: (zone: string) => void,
) {
  const pending = useRef<Anchor | null>(null);
  useLayoutEffect(() => {
    const el = frame.current;
    const sheet = surface.current;
    if (!el || !sheet) return;
    function place(view: HTMLElement, map: HTMLElement, anchor: Anchor) {
      const box = map.getBoundingClientRect();
      view.scrollBy({
        left: box.left + box.width * anchor.u - anchor.x,
        top: box.top + box.height * anchor.v - anchor.y,
        behavior: "instant",
      });
    }
    if (pending.current) {
      if (pending.current.zoom === zoom) place(el, sheet, pending.current);
      pending.current = null;
    }
    let pinch: Pinch | undefined;
    const reset = () => {
      pinch = undefined;
      sheet.style.removeProperty("transform");
      sheet.style.removeProperty("transform-origin");
    };
    const begin = (e: TouchEvent) => {
      const start = pair(e.touches, el);
      if (!start || start.span < 8) {
        reset();
        return;
      }
      const box = sheet.getBoundingClientRect();
      if (!box.width || !box.height) return;
      if (e.cancelable) e.preventDefault();
      const u = (start.x - box.left) / box.width,
        v = (start.y - box.top) / box.height;
      pinch = { ...start, anchor: { u, v, x: start.x, y: start.y, zoom } };
      sheet.style.transformOrigin = u * 100 + "% " + v * 100 + "%";
    };
    const move = (e: TouchEvent) => {
      if (!pinch) return;
      const pos = pair(e.touches, el);
      if (!pos) return;
      if (e.cancelable) e.preventDefault();
      const next = limitZoom((zoom * pos.span) / pinch.span);
      pinch.anchor = { ...pinch.anchor, x: pos.x, y: pos.y, zoom: next };
      sheet.style.transform =
        "translate(" +
        (pos.x - pinch.x) +
        "px," +
        (pos.y - pinch.y) +
        "px) scale(" +
        next / zoom +
        ")";
    };
    const end = () => {
      if (!pinch) return;
      const { anchor } = pinch;
      reset();
      if (anchor.zoom === zoom) {
        place(el, sheet, anchor);
        return;
      }
      pending.current = anchor;
      setZoom(anchor.zoom);
      setZone("");
    };
    el.addEventListener("touchstart", begin, { passive: false });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", reset);
    return () => {
      reset();
      el.removeEventListener("touchstart", begin);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", reset);
    };
  }, [frame, surface, zoom, setZoom, setZone]);
}
