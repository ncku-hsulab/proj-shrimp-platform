// Adapted for this application from Animate UI Auto Height & useAutoHeight.
// See Animate-UI-LICENSE.md. Keep a plain measuring node so dialog transforms
// never feed their own scale back into the observed content height.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";

export function AutoHeight({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  const reduce = useReducedMotion();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || reduce) return;
    let frame = 0;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const ratio = window.devicePixelRatio || 1;
      const next =
        Math.ceil((entry.borderBoxSize?.[0]?.blockSize ?? el.offsetHeight) * ratio) / ratio;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setHeight(next));
    });
    setHeight(el.offsetHeight);
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [reduce]);
  return (
    <motion.div
      data-expander=""
      initial={false}
      className={className}
      animate={{ height: reduce || height === undefined ? "auto" : height }}
      transition={{ type: "spring", stiffness: 430, damping: 38, restDelta: 0.1 }}
      style={{ overflow: "clip" }}
    >
      <div ref={ref} style={{ display: "flow-root" }}>
        {children}
      </div>
    </motion.div>
  );
}
