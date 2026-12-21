import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { useRef, useLayoutEffect, useState, type ReactNode } from "react";
import type { GrowthGroup } from "./lineage";

// The chart precedes the list on narrow screens. Its height changes with the selection.
export function GrowthWindow({
  entries,
  children,
}: {
  entries: GrowthGroup[];
  children: (item: GrowthGroup) => ReactNode;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  useLayoutEffect(() => {
    const node = list.current!;
    const measure = () => setOffset(node.getBoundingClientRect().top + window.scrollY);
    const observer = new ResizeObserver(measure);
    const parent = node.closest(".lineage")!;
    observer.observe(parent);
    parent.querySelectorAll(".lineage-chart,.lineage-tools").forEach((el) => observer.observe(el));
    measure();
    return () => {
      observer.disconnect();
    };
  }, []);
  // Read live measurements here, without compiler memoization.
  // oxlint-disable-next-line react/incompatible-library
  const virtual = useWindowVirtualizer({
    count: entries.length,
    estimateSize: () => 84,
    getItemKey: (i) => entries[i].key,
    scrollMargin: offset,
    overscan: 6,
  });
  const items = virtual.getVirtualItems();
  return (
    <div ref={list} style={{ height: virtual.getTotalSize() }}>
      <div style={{ paddingTop: Math.max(0, (items[0]?.start ?? offset) - offset) }}>
        {items.map((item) => (
          <div
            style={{ display: "flow-root" }}
            key={item.key}
            data-index={item.index}
            ref={virtual.measureElement}
          >
            {children(entries[item.index])}
          </div>
        ))}
      </div>
    </div>
  );
}
