import { useLayoutEffect, type RefObject } from "react";

export interface DialogOrigin {
  source: RefObject<HTMLElement | null>;
  label: string;
}

// Expand the live sheet from a full-width summary. Translate the heading
// and reveal the body at its real size, keeping charts and type undistorted.
export function useDialogOrigin(
  panel: RefObject<HTMLElement | null>,
  origin: DialogOrigin | undefined,
  active: boolean,
) {
  const source = origin?.source;
  useLayoutEffect(() => {
    const from = source?.current;
    const to = panel.current;
    const backdrop = to?.parentElement;
    if (!active || !from || !to || !backdrop) return;
    const start = from.querySelector<HTMLElement>("[data-dialog-label]");
    const end = to.querySelector<HTMLElement>(".dialog-key");
    if (!start || !end) return;
    const reset = () => {
      start.removeAttribute("data-in-flight");
      to.removeAttribute("data-expanding");
      to.style.removeProperty("--sheet-travel");
    };
    const measure = () => {
      const rect = from.getBoundingClientRect();
      const label = start.getBoundingClientRect();
      const distance = rect.top - (backdrop.getBoundingClientRect().bottom - to.offsetHeight);
      if (
        rect.height <= 0 ||
        rect.height >= to.offsetHeight ||
        distance <= 0 ||
        !from.isConnected
      ) {
        reset();
        return;
      }
      to.style.setProperty("--sheet-travel", distance + "px");
      to.style.setProperty("--sheet-trim", to.offsetHeight - rect.height + "px");
      to.style.setProperty(
        "--key-x",
        label.left - to.getBoundingClientRect().left - end.offsetLeft + "px",
      );
      to.style.setProperty(
        "--key-y",
        label.top - rect.top + (label.height - end.offsetHeight) / 2 - end.offsetTop + "px",
      );
      start.setAttribute("data-in-flight", "");
      to.setAttribute("data-expanding", "");
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const node of [from, to, backdrop, start, end]) observer.observe(node);
    return () => {
      observer.disconnect();
      reset();
    };
  }, [active, panel, source]);
}
