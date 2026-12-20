import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import "./swipe-row.css";

type Grip = { id: number; x: number; y: number; horizontal: boolean };
type Props = {
  children: ReactNode;
  className?: string;
  action: ReactNode;
  onAction: () => void;
  disabled?: boolean;
};

const threshold = 76;
const controls =
  "button, a, label, input, textarea, select, details, [contenteditable], [role=button], [tabindex]";
const selecting = () => window.getSelection()?.type === "Range";

// A touch shortcut for an existing, non-destructive button in the row.
// Only distance at release counts. A flick or a cancelled pan cannot commit.
export function SwipeRow({ disabled, ...props }: Props) {
  if (disabled) return <div className={props.className}>{props.children}</div>;
  return <ActiveRow {...props} />;
}

function ActiveRow({ children, className, action, onAction }: Omit<Props, "disabled">) {
  const grip = useRef<Grip | null>(null);
  const reduce = useReducedMotion();
  const shift = useMotionValue(0);
  const reveal = useTransform(shift, [0, threshold], [-threshold, 0]);
  const opacity = useTransform(shift, [0, 34], [0, 1]);
  const [ready, setReady] = useState(false);

  function reset() {
    if (!grip.current) return;
    grip.current = null;
    setReady(false);
    if (reduce) shift.jump(0);
    else if (shift.get()) animate(shift, 0, { type: "spring", stiffness: 540, damping: 43 });
  }
  function start(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "touch") return;
    if (!e.isPrimary) return reset();
    const control = e.target instanceof Element ? e.target.closest(controls) : null;
    if (e.clientX < 24 || e.currentTarget.contains(control) || selecting()) return;
    grip.current = { id: e.pointerId, x: e.clientX, y: e.clientY, horizontal: false };
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const start = grip.current;
    if (start?.id !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = Math.abs(e.clientY - start.y);
    if (!start.horizontal && Math.max(Math.abs(dx), dy) < 9) return;
    if (dx < 0 || dy > Math.max(9, dx * 0.6) || selecting()) return reset();
    if (!start.horizontal) {
      start.horizontal = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setReady(dx >= threshold);
    const extra = Math.max(0, dx - threshold);
    shift.jump(Math.min(dx, threshold) + (extra * 18) / (extra + 60));
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    const start = grip.current;
    if (start?.id !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const run =
      start.horizontal &&
      dx >= threshold &&
      Math.abs(e.clientY - start.y) < dx * 0.6 &&
      !selecting();
    reset();
    if (run) onAction();
  }

  return (
    <div
      className="swipe-row"
      data-ready={ready || undefined}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={reset}
      onContextMenu={reset}
      onLostPointerCapture={(event) => {
        if (event.target === event.currentTarget) reset();
      }}
    >
      <motion.span className="swipe-action" aria-hidden style={{ x: reveal, opacity }}>
        {action}
      </motion.span>
      <motion.div className={className} style={{ x: shift }}>
        {children}
      </motion.div>
    </div>
  );
}
