import { useLayoutEffect, useRef, type RefObject } from "react";
import { origin, type Projection } from "@/features/map/projection";
import { useWorkspaceRef } from "@/app/state";

type MapElement = RefObject<HTMLDivElement | null>;
type Position = { x: number; y: number; zoom: number };

// Keep the world point under the centre, not the scroll percentage. A
// rotated plan can place the same tank at quite different pixel offsets.
export function useMapPosition(
  frame: MapElement,
  surface: MapElement,
  scope: string,
  zoom: number,
  pose: Projection,
) {
  const positionRef = useWorkspaceRef<Position | null>("planPosition-" + scope, null);
  const camera = useRef(pose);
  const reproject = useRef<(() => void) | null>(null);
  // One observer per zoom level. Only the projection changes during an orbit.
  useLayoutEffect(() => {
    camera.current = pose;
    reproject.current?.();
  }, [pose]);

  useLayoutEffect(() => {
    if (zoom === 1) {
      positionRef.current = null;
      return;
    }
    const view = frame.current;
    const sheet = surface.current;
    if (!view || !sheet) return;
    let width = view.clientWidth;
    let height = view.clientHeight;
    let left = -1;
    let top = -1;

    function remember() {
      if (!view || !sheet || !width || !height) return;
      // Some browsers clamp scroll offsets before delivering a resize.
      if (view.clientWidth !== width || view.clientHeight !== height) return;
      if (view.scrollLeft === left && view.scrollTop === top) return;
      left = view.scrollLeft;
      top = view.scrollTop;
      if (!sheet.offsetWidth || !sheet.offsetHeight) return;
      positionRef.current = {
        ...camera.current.world(
          (left + width / 2 - sheet.offsetLeft) / sheet.offsetWidth,
          (top + height / 2 - sheet.offsetTop) / sheet.offsetHeight,
        ),
        zoom,
      };
    }
    function restore() {
      const anchor = positionRef.current;
      if (!view || !sheet || !anchor || anchor.zoom !== zoom) return remember();
      width = view.clientWidth;
      height = view.clientHeight;
      const pose = camera.current;
      const location = pose.project(anchor.x, anchor.y, origin.z);
      const u = (location.x - pose.left) / pose.width;
      const v = (location.y - pose.top) / pose.height;
      view.scrollTo({
        left: sheet.offsetLeft + sheet.offsetWidth * u - width / 2,
        top: sheet.offsetTop + sheet.offsetHeight * v - height / 2,
        behavior: "instant",
      });
      // A clamped position on the wide screen must not replace the original
      // anchor when the phone is rotated back without a manual pan.
      left = view.scrollLeft;
      top = view.scrollTop;
    }

    reproject.current = restore;
    restore();
    const observer = new ResizeObserver(() => {
      if (width !== view.clientWidth || height !== view.clientHeight) restore();
    });
    observer.observe(view);
    view.addEventListener("scroll", remember, { passive: true });
    return () => {
      reproject.current = null;
      observer.disconnect();
      view.removeEventListener("scroll", remember);
    };
  }, [frame, surface, zoom, positionRef]);
}
