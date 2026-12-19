import { useLayoutEffect, type RefObject } from "react";
import { useWorkspaceRef } from "@/app/state";

type MapElement = RefObject<HTMLDivElement | null>;
type Position = { u: number; v: number; zoom: number };

// A pixel offset belongs to a particular viewport. Store the location on
// the diagram instead, so rotation, split view and hiding the inspector
// keep the same location even if the map is temporarily narrower than it.
export function useMapPosition(
  frame: MapElement,
  surface: MapElement,
  scope: string,
  zoom: number,
) {
  const position = useWorkspaceRef<Position | null>("planPosition-" + scope, null);
  useLayoutEffect(() => {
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
      position.current = {
        u: (left + width / 2 - sheet.offsetLeft) / sheet.offsetWidth,
        v: (top + height / 2 - sheet.offsetTop) / sheet.offsetHeight,
        zoom,
      };
    }
    function restore() {
      const anchor = position.current;
      if (!view || !sheet || !anchor || anchor.zoom !== zoom) return remember();
      width = view.clientWidth;
      height = view.clientHeight;
      view.scrollTo({
        left: sheet.offsetLeft + sheet.offsetWidth * anchor.u - width / 2,
        top: sheet.offsetTop + sheet.offsetHeight * anchor.v - height / 2,
        behavior: "instant",
      });
      // A clamped position on the wide screen must not replace the original
      // anchor when the phone is rotated back without a manual pan.
      left = view.scrollLeft;
      top = view.scrollTop;
    }

    restore();
    const observer = new ResizeObserver(() => {
      if (width !== view.clientWidth || height !== view.clientHeight) restore();
    });
    observer.observe(view);
    view.addEventListener("scroll", remember, { passive: true });
    return () => {
      observer.disconnect();
      view.removeEventListener("scroll", remember);
    };
  }, [frame, surface, zoom, position]);
}
