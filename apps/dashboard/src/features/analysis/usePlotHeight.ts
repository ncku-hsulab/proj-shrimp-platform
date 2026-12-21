import { useLayoutEffect, useRef, useState } from "react";

// Let the controls and labels take their natural height first. Small screens
// keep a readable minimum and can scroll to reach the last reading.
export function usePlotHeight(fallback: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(fallback);
  useLayoutEffect(() => {
    const host = ref.current;
    const panel = host?.closest<HTMLElement>(".lineage-chart");
    if (!host || !panel) return;
    function resize() {
      const plot = host?.querySelector<HTMLElement>(".trend-plot");
      if (!plot || !panel) return;
      const gap =
        plot.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop;
      const usable = panel.clientHeight - gap - 20;
      setHeight(
        window.innerWidth <= 960 ? fallback : Math.min(510, Math.max(160, Math.floor(usable))),
      );
    }
    const observer = new ResizeObserver(resize);
    observer.observe(panel);
    observer.observe(host);
    resize();
    return () => observer.disconnect();
  }, [fallback]);
  return { ref, height };
}
