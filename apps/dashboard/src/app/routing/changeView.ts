import { flushSync } from "react-dom";

type Change = "map-change" | "site";

// Only scene replacements need a snapshot. Resizing and tilt are continuous.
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
