import { useLayoutEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";

type Change = {
  panel: HTMLElement;
  width: number;
  height: number;
  backwards: boolean;
  from?: string;
};

// Keep the one dialog, focus trap and scrim. Animate the surface to its newly
// measured dimensions and the incoming content in reading direction. Replacing
// the form immediately also prevents stale fields participating in validation.
export function useDialogStep<T extends string>(initial?: T) {
  const [step, setStep] = useState(initial);
  const pending = useRef<Change | null>(null);
  const active = useRef<Animation[]>([]);
  const reduced = useReducedMotion();
  function go(next: T | undefined, source: HTMLElement | null) {
    const panel = source?.closest<HTMLElement>(".dialog");
    if (panel && next !== step) {
      pending.current = {
        panel,
        width: panel.offsetWidth,
        height: panel.offsetHeight,
        backwards: !next,
        from: step,
      };
    }
    setStep(next);
  }
  useLayoutEffect(() => {
    const start = pending.current;
    if (!start) return;
    pending.current = null;
    const { panel, width, height, backwards, from } = start;
    const body = panel.querySelector<HTMLElement>(".dialog-body");
    if (!body || !panel.isConnected) return;
    const scroll = body.scrollTop;
    const target =
      backwards && from
        ? body.querySelector<HTMLElement>('[data-step="' + CSS.escape(from) + '"]')
        : null;
    if (!backwards) body.scrollTop = 0;
    (target ?? panel).focus({ preventScroll: true });
    if (target) {
      const rect = target.getBoundingClientRect();
      const bounds = body.getBoundingClientRect();
      if (rect.top < bounds.top || rect.bottom > bounds.bottom || scroll)
        target.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
    if (reduced || !panel.animate) return;
    const to = { height: panel.offsetHeight + "px", width: panel.offsetWidth + "px" };
    const settings = { duration: 285, easing: "cubic-bezier(.21,.87,.22,1)" };
    const pages = [body, panel.querySelector<HTMLElement>(".dialog-footer")].filter(
      (x): x is HTMLElement => !!x,
    );
    active.current = [
      panel.animate([{ width: width + "px", height: height + "px" }, to], settings),
      ...pages.map((el) =>
        el.animate(
          [
            { opacity: 0.08, transform: "translateX(" + (backwards ? -17 : 17) + "px)" },
            { opacity: 1, transform: "translateX(0)" },
          ],
          { ...settings, duration: 235 },
        ),
      ),
    ];
    return () => {
      for (const a of active.current) a.cancel();
      active.current = [];
    };
  }, [step, reduced]);
  return [step, go] as const;
}
