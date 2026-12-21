import { useLayoutEffect, useRef, type RefObject } from "react";
import { useReducedMotion } from "motion/react";

// One surface from loading to content. Grow from the size last painted and let
// the new content arrive inside it, instead of replacing the whole dialog.
export function useDialogSettle(panel: RefObject<HTMLElement | null>, phase?: string) {
  const reduced = useReducedMotion();
  const painted = useRef<{ width: number; height: number } | null>(null);
  const previous = useRef(phase);
  const running = useRef<Animation[]>([]);
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el || phase === undefined) return;
    const observer = new ResizeObserver(() => {
      painted.current = { width: el.offsetWidth, height: el.offsetHeight };
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [panel, phase]);
  useLayoutEffect(() => {
    const el = panel.current;
    const from = painted.current;
    if (previous.current === phase) return;
    previous.current = phase;
    for (const animation of running.current) animation.cancel();
    running.current = [];
    if (!el || !from || reduced || !el.animate) return;
    const size = (box: { width: number; height: number }) => ({
      width: box.width + "px",
      height: box.height + "px",
    });
    const to = { width: el.offsetWidth, height: el.offsetHeight };
    const parts = el.querySelectorAll<HTMLElement>(".dialog-body, .dialog-footer:not(:empty)");
    running.current = [
      el.animate([size(from), size(to)], {
        duration: 320,
        easing: "cubic-bezier(.22,.9,.24,1)",
      }),
      ...[...parts].map((part) =>
        part.animate(
          [
            { opacity: 0, transform: "translateY(8px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 260, delay: 40, easing: "ease-out", fill: "backwards" },
        ),
      ),
    ];
  }, [panel, phase, reduced]);
}
