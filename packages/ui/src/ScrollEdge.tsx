import { useLayoutEffect, useRef } from "react";
import "./ScrollEdge.css";

// Paired sentinels at the limits of a scrolling pane. An observer tracks
// content changes (including expanding details) without a scroll listener.
function Edge({ start }: { start?: boolean }) {
  const sentinel = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const marker = sentinel.current;
    const root = marker?.parentElement;
    if (!marker || !root) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        marker.toggleAttribute("data-more", !entry.isIntersecting);
      },
      { root, rootMargin: "2px 0px" },
    );
    observer.observe(marker);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <span aria-hidden="true" data-start={start} className="scroll-limit" ref={sentinel} />
      <span aria-hidden="true" data-start={start} className="scroll-edge" />
    </>
  );
}

export function ScrollStart() {
  return <Edge start />;
}

export function ScrollEdge() {
  return <Edge />;
}
