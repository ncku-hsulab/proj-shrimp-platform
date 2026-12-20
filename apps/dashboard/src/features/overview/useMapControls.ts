import { useLayoutEffect, useRef, useState } from "react";
import type { Pond } from "@/api/types";
import { useWorkspaceRef, useWorkspaceState } from "@/app/state";
import { extent, labelOffset } from "./locator";
import { limitZoom, useMapPinch } from "./useMapPinch";
import { useMapPan } from "./useMapPan";
export const narrowView = () =>
  matchMedia("(max-width:600px), (max-width:960px) and (max-height:540px)").matches;

function zoneBounds(node: HTMLElement, area: string) {
  const group = Array.from(node.querySelectorAll<SVGGElement>("[data-pond-code]")).filter(
    (p) => p.dataset.zone === area,
  );
  return group.length ? extent(group.map((p) => p.getBoundingClientRect())) : null;
}

// Check the surrounding geometry only for the visible, stationary beacon.
// This keeps fitting labels off the camera's per-frame path.
function placeBeacon(
  tag: HTMLSpanElement,
  el: HTMLElement,
  sheet: HTMLElement,
  bounds: DOMRect,
  x: number,
  y: number,
) {
  if (!bounds.width || !bounds.height) return;
  const half = Math.max(35, tag.offsetWidth / 2 + 4);
  const left = Math.max(half, Math.min(bounds.width - half, x));
  const occupied = Array.from(sheet.querySelectorAll("[data-pond-code], .plan-label text")).map(
    (node) => node.getBoundingClientRect(),
  );
  const area = el.getBoundingClientRect();
  const limits = {
    ...extent([bounds]),
    top: area.top,
    bottom: area.bottom,
  };
  const offset = labelOffset(
    left + bounds.left,
    y + bounds.top,
    tag.offsetWidth + 5,
    tag.offsetHeight + 4,
    occupied,
    limits,
  );
  // Keep the anchor proportional to the drawing. While the inspector moves
  // the drawing resizes continuously, only selecting a new pond should tween.
  tag.style.left = (x / bounds.width) * 100 + "%";
  tag.style.setProperty("--delta", x - left + "px");
  tag.style.top = (y / bounds.height) * 100 + "%";
  tag.style.setProperty("--rise", offset + "px");
  tag.style.setProperty("--leader", Math.max(0, Math.abs(offset) - 6) + "px");
  tag.classList.toggle("below", offset > 0);
}

export function useMapControls(scope: string) {
  const frame = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useWorkspaceState("planZoom-" + scope, 1);
  const [focus, setFocus] = useState(0);
  const centeredRef = useRef(false);
  const targetZoomRef = useRef(0);
  const [zone, setZone] = useWorkspaceState("planZone-" + scope, "");
  function change(next: number, area = "") {
    setZone(area);
    centeredRef.current = true;
    targetZoomRef.current = limitZoom(next);
    setZoom(targetZoomRef.current);
    setFocus((n) => n + 1);
  }
  function moveTo(area: string) {
    const el = frame.current;
    const box = el && zoneBounds(el, area);
    if (!box || !el) {
      change(1);
      return;
    }
    const size =
      zoom *
      Math.min(el.clientWidth / (box.right - box.left), el.clientHeight / (box.bottom - box.top));
    change(size * 0.82, area);
  }
  useMapPan(frame, zoom > 1);
  useMapPinch(frame, surface, zoom, setZoom, setZone);

  return {
    frame,
    label,
    surface,
    focus,
    centeredRef,
    targetZoomRef,
    zoom,
    setZoom,
    zone,
    setZone,
    moveTo,
    change,
  };
}

export type MapControls = ReturnType<typeof useMapControls>;

export function useMapTarget(
  controls: MapControls,
  scope: string,
  selected: Pond,
  relief: boolean,
  atRest: boolean,
  request: number,
  version: Pond["version"] | undefined,
) {
  const { frame, label, surface, focus, centeredRef, targetZoomRef, zoom, setZoom, zone, setZone } =
    controls;
  const previousRef = useWorkspaceRef("planSelection-" + scope, selected.code);
  const lastRequest = useRef(0);
  const initialViewRef = useWorkspaceRef("initialArea-" + scope, false);
  useLayoutEffect(() => {
    const el = frame.current;
    const sheet = surface.current;
    const target = el?.querySelector<SVGGElement>('[aria-pressed="true"][data-pond-code]');
    if (!atRest || !el || !sheet || !target) return;
    const changed = previousRef.current !== selected.code || lastRequest.current !== request;
    previousRef.current = selected.code;
    lastRequest.current = request;
    // Strict mode can replay this effect before the external workspace state
    // commits its next zoom. Center only against the new sheet dimensions.
    if (targetZoomRef.current && zoom !== targetZoomRef.current) return;
    targetZoomRef.current = 0;
    if (!initialViewRef.current) {
      initialViewRef.current = true;
      if (relief && narrowView()) {
        const zoneBox = zoneBounds(el, selected.zone);
        if (zoneBox) {
          const ratio =
            0.83 *
            Math.min(
              el.clientWidth / (zoneBox.right - zoneBox.left),
              el.clientHeight / (zoneBox.bottom - zoneBox.top),
            );
          if (ratio > 1.05) {
            centeredRef.current = true;
            setZone(selected.zone);
            targetZoomRef.current = limitZoom(ratio);
            setZoom(targetZoomRef.current);
            return;
          }
        }
      }
    }
    if (changed && zoom > 1) {
      const box = target.getBoundingClientRect();
      const viewport = el.getBoundingClientRect();
      const outside =
        box.left < viewport.left ||
        box.right > viewport.right ||
        box.top < viewport.top ||
        box.bottom > viewport.bottom;
      if (outside) centeredRef.current = true;
      if (zone && selected.zone !== zone) setZone("");
    }
    function locate() {
      const tag = label.current;
      if (!tag || !sheet || !target || !el) return;
      const bounds = sheet.getBoundingClientRect();
      const box = target.getBoundingClientRect();
      const x = box.left + box.width / 2 - bounds.left;
      const y = box.top + box.height / 2 - bounds.top;

      if (relief && zoom === 1 && !tag.hidden) placeBeacon(tag, el, sheet, bounds, x, y);
      if (centeredRef.current) {
        centeredRef.current = false;
        const group = !changed && zone && zoneBounds(el, zone);
        el.scrollTo({
          left:
            sheet.offsetLeft +
            (group ? (group.left + group.right) / 2 - bounds.left : x) -
            el.clientWidth / 2,
          top:
            sheet.offsetTop +
            (group ? (group.top + group.bottom) / 2 - bounds.top : y) -
            el.clientHeight / 2,
          behavior:
            narrowView() || matchMedia("(prefers-reduced-motion: reduce)").matches
              ? "instant"
              : "smooth",
        });
      }
    }
    locate();

    if (!relief || zoom > 1) return;
    const observer = new ResizeObserver(locate);
    observer.observe(sheet);
    return () => observer.disconnect();
  }, [
    scope,
    frame,
    label,
    surface,
    centeredRef,
    targetZoomRef,
    selected.code,
    selected.zone,
    relief,
    atRest,
    zoom,
    zone,
    focus,
    previousRef,
    initialViewRef,
    version,
    setZoom,
    request,
    setZone,
  ]);
}
