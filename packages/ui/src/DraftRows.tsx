import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Undo2 } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { AutoHeight } from "./AutoHeight";
import { revealSection } from "./revealSection";
import "./draft-rows.css";

// Keep a removed draft line until another edit to that list. Never roll back
// another field, or put old items into a later version of the list.
export function useDraftRows<T>(rows: T[], change: (next: T[]) => void, minimum = 1) {
  const [undo, remember] = useState<{ previous: T[]; kept: T[]; label: string }>();
  const active =
    undo && undo.kept.length === rows.length && undo.kept.every((item, i) => item === rows[i]);
  function remove(index: number, label: string) {
    if (rows.length <= minimum || index < 0 || index >= rows.length) return;
    const kept = rows.filter((_, i) => i !== index);
    remember({ previous: rows, kept, label });
    change(kept);
  }
  const restore = active ? (
    <UndoLine
      label={undo.label}
      onUndo={() => {
        change(undo.previous);
        remember(undefined);
      }}
    />
  ) : null;
  return { remove, restore };
}

function UndoLine({ label, onUndo }: { label: string; onUndo: () => void }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className="undo-line"
      initial={reduce ? false : { y: -5, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.16 }}
    >
      <output>已移除{label}</output>
      <button type="button" onClick={onUndo}>
        <Undo2 size={16} aria-hidden />
        復原
      </button>
    </motion.div>
  );
}

// Use a single visual trunk for a source split into several destinations.
// The number of rows and the individual percentages are derived from the
// same counts as the form. An over-allocation must never look complete.
export function Branches({
  total,
  counts,
  children,
}: {
  total: number;
  counts: number[];
  children: ReactNode;
}) {
  const sum = counts.reduce((s, v) => s + v, 0);
  const previous = useRef(counts.length);
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const grew = counts.length > previous.current;
    previous.current = counts.length;
    if (grew) return revealSection(container.current?.lastElementChild);
  }, [counts.length]);
  return (
    <>
      <div className="branch-meter" data-over={sum > total || undefined} aria-hidden>
        {counts.map((count, i) => (
          <i
            key={i}
            style={{
              width: (total > 0 ? Math.max(0, Math.min(100, (100 * count) / total)) : 0) + "%",
            }}
          />
        ))}
      </div>
      <AutoHeight className="branch-frame">
        <div className="draft-branches" data-split={counts.length > 1 || undefined} ref={container}>
          {children}
        </div>
      </AutoHeight>
    </>
  );
}
