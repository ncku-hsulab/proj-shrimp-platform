import { useCompact } from "@/hooks/useCompact";
import { useVirtualizer, useWindowVirtualizer } from "@tanstack/react-virtual";
import { useRef, useLayoutEffect, useState, type ReactNode } from "react";
import type { GrowthGroup } from "./lineage";

type Props = { entries: GrowthGroup[]; children: (item: GrowthGroup) => ReactNode };
export function GrowthWindow(props: Props) {
  return useCompact() ? <PageList {...props} /> : <PanelList {...props} />;
}
function PanelList({ entries, children }: Props) {
  const scroll = useRef<HTMLElement>(null);
  // Keep live layout measurements out of compiler memoization.
  // oxlint-disable-next-line react/incompatible-library
  const v = useVirtualizer({
    count: entries.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => 82,
    getItemKey: (i) => entries[i].key,
    overscan: 6,
  });
  const items = v.getVirtualItems();
  return (
    <section className="growth-scroll" ref={scroll} aria-label="分析名冊">
      <div style={{ height: v.getTotalSize() }}>
        <div style={{ paddingTop: items[0]?.start ?? 0 }}>
          {items.map((item) => (
            <div
              style={{ display: "flow-root" }}
              key={item.key}
              data-index={item.index}
              ref={v.measureElement}
            >
              {children(entries[item.index])}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
function PageList({ entries, children }: Props) {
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
