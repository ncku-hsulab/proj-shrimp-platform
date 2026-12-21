import type { ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import "./weigh-scene.css";

const seats = [
  [118, 50],
  [82, 50],
  [154, 50],
  [100, 36],
  [136, 36],
  [64, 38],
  [172, 38],
  [118, 23],
  [84, 23],
  [152, 23],
] as const;

// The pan fills as shrimp are counted, and the display reads the mean. It says
// what the two numbers below are for without a line of instructions.
export function WeighScene({
  count,
  loaded,
  children,
}: {
  count: number;
  loaded: boolean;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const shown = Number.isFinite(count) ? Math.max(0, Math.min(seats.length, Math.trunc(count))) : 0;
  return (
    <div className="weigh-scene" data-loaded={loaded || undefined}>
      <svg viewBox="0 0 236 96" aria-hidden focusable="false">
        <linearGradient id="weigh-metal" x1="0" x2="0" y1="0" y2="1">
          <stop className="weigh-metal-top" />
          <stop className="weigh-metal-low" offset="1" />
        </linearGradient>
        <motion.g
          initial={false}
          animate={{ y: loaded ? 5 : 0 }}
          transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 260, damping: 15 }}
        >
          {!shown &&
            seats.slice(0, 5).map(([x, y]) => (
              <g
                key={x + "/" + y}
                className="weigh-ghost"
                transform={"translate(" + (x - 14) + " " + (y - 9) + ")"}
              >
                <path d="M2 15C1 6 9 1 17 3q9 2 10 9-5-4-10-3-7 1-8 7l-4 3Z" />
              </g>
            ))}
          <AnimatePresence initial={false}>
            {seats.slice(0, shown).map(([x, y], i) => (
              <motion.g
                key={i}
                className="weigh-shrimp"
                initial={{ opacity: 0, x: x - 14, y: reduced ? y - 9 : y - 34 }}
                animate={{ opacity: 1, x: x - 14, y: y - 9 }}
                exit={{ opacity: 0, x: x - 14, y: reduced ? y - 9 : y - 24 }}
                transition={
                  reduced
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 340, damping: 22, delay: i * 0.025 }
                }
              >
                <path d="M2 15C1 6 9 1 17 3q9 2 10 9-5-4-10-3-7 1-8 7l-4 3Z" />
                <path
                  className="weigh-lines"
                  d="M11 5.5q2 2 1 5M17 3.5q1 3-1 5.5M27 12l5-4m-5 4 6 0"
                />
              </motion.g>
            ))}
          </AnimatePresence>
          <path className="weigh-pan" d="M34 62h168q-3 11-15 11H49q-12 0-15-11Z" />
        </motion.g>
        <path className="weigh-base" d="M108 78h20l3 12h-26Z" />
      </svg>
      <div className="weigh-readout">{children}</div>
    </div>
  );
}
