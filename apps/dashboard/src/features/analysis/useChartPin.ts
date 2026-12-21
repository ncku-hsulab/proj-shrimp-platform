import { useLayoutEffect, useRef } from "react";

// A batch tree can be taller than the viewport. Let it travel with the page
// until the plot's lower edge is visible, then pin it next to the long roster.
export function useChartPin(selection: string) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const chart = ref.current;
    if (!chart) return;
    const tools = chart.closest(".lineage")?.querySelector(".lineage-tools");
    if (!tools) return;
    let overflow = 0;
    let offset = 0;
    let previous = window.scrollY;
    function scroll() {
      offset = Math.min(overflow, Math.max(0, offset + window.scrollY - previous));
      previous = window.scrollY;
      chart?.style.setProperty("--plot-offset", offset + "px");
    }
    function measure() {
      if (!chart || !tools) return;
      overflow = Math.max(
        0,
        chart.offsetHeight + tools.getBoundingClientRect().bottom + 24 - window.innerHeight,
      );
      scroll();
    }
    const observer = new ResizeObserver(measure);
    observer.observe(chart);
    observer.observe(tools);
    measure();
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("resize", measure);
      observer.disconnect();
    };
  }, [selection]);
  return ref;
}
