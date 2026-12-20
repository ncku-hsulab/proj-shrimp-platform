import { flushSync } from "react-dom";

type Change = "pond-resize" | "map-change";

// Capture the old and new layouts once. Animating the actual width would
// resize the WebGL buffer and recenter the selected pond on every frame.
export function changeView(kind: Change, update: () => void) {
  if (
    typeof document.startViewTransition !== "function" ||
    !CSS.supports("selector(:active-view-transition-type(map-change))") ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    update();
    return;
  }
  const transition = document.startViewTransition({
    types: ["workspace", kind],
    update: () => flushSync(update),
  });
  // A second choice can interrupt the first before its snapshot is ready.
  void transition.ready.catch(() => {});
}
