import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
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
  label: ReactNode;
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
      <Reveal open={open} id={id}>
        <div className="disclosure-inner" ref={inner}>
          {children}
        </div>
      </Reveal>
    </div>
  );
}

// Keep the exiting contents mounted until the surrounding layout settles.
type RevealProps = { children: ReactNode; className?: string; id?: string };

export function Reveal({ open, ...props }: RevealProps & { open: boolean }) {
  return <AnimatePresence initial={false}>{open && <RevealBody {...props} />}</AnimatePresence>;
}

function RevealBody({ children, className, id }: RevealProps) {
  const present = useIsPresent();
  const reduce = useReducedMotion();
  return (
    <motion.div
      data-expander=""
      inert={!present}
      className={className}
      id={id}
      initial={reduce ? false : { height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: reduce ? 0 : 0.23, ease: [0.18, 0.8, 0.3, 1] }}
      style={{ overflow: "clip" }}
    >
      {children}
    </motion.div>
  );
}
