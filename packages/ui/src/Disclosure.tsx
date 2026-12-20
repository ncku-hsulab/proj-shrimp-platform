import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import { revealSection } from "./revealSection";
import "./disclosure.css";

export function Disclosure({
  label,
  summary,
  children,
  initial = false,
  open: controlled,
  onOpenChange,
  icon,
  className = "",
}: {
  label: string;
  summary?: ReactNode;
  children: ReactNode;
  initial?: boolean;
  open?: boolean;
  onOpenChange?: (value: boolean) => void;
  icon?: ReactNode;
  className?: string;
}) {
  const [local, setLocal] = useState(initial);
  const open = controlled ?? local;
  const reduce = useReducedMotion();
  const id = useId();
  const expandedHere = useRef(false);
  const inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!open || !expandedHere.current) return;
    expandedHere.current = false;
    return revealSection(inner.current, { above: 60, below: 30, preview: 168 });
  }, [open]);
  return (
    <div className={"disclosure " + className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          expandedHere.current = !open;
          if (controlled === undefined) setLocal(!open);
          onOpenChange?.(!open);
        }}
      >
        {icon}
        <span>{label}</span>
        <span>{!open && summary}</span>
        <ChevronDown aria-hidden size={16} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            data-expander=""
            id={id}
            initial={reduce ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduce ? 0 : 0.21, ease: [0.18, 0.8, 0.3, 1] }}
            style={{ overflow: "clip" }}
          >
            <div className="disclosure-inner" ref={inner}>
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
