import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { ChevronsRight, Check } from "lucide-react";
import { StatusMark } from "./StatusMark";
import "./slide-commit.css";

// Use only after reviewing a group of records. A partial swipe never counts
// as a tap, and every path must still go through the caller's validation.
export function SlideCommit({
  label,
  action,
  disabled,
  loading,
  onCommit,
}: {
  label: string;
  action: string;
  disabled?: boolean;
  loading: boolean;
  onCommit: () => void;
}) {
  const help = useId();
  const locked = disabled || loading;
  const grip = useRef<{ pointer: number; start: number; width: number; moved: boolean } | null>(
    null,
  );
  const ignore = useRef(false);
  const progress = useMotionValue(0);
  const track = useTransform(progress, (n) => n * 100 + "%");
  const opacity = useTransform(progress, [0, 0.42], [1, 0]);
  const [ready, near] = useState(false);
  const [armed, arm] = useState(false);
  const reduce = useReducedMotion();
  function reset() {
    grip.current = null;
    arm(false);
    near(false);
    if (reduce) progress.jump(0);
    else void animate(progress, 0, { type: "spring", stiffness: 430, damping: 34 });
  }
  if (locked && (armed || ready)) {
    arm(false);
    near(false);
  }
  useLayoutEffect(() => {
    if (!locked) return;
    grip.current = null;
    progress.jump(0);
  }, [locked, progress]);
  function move(e: PointerEvent<HTMLButtonElement>) {
    const info = grip.current;
    if (!info || e.pointerId !== info.pointer || locked) return;
    const delta = e.clientX - info.start;
    if (!info.moved && Math.abs(delta) < 6) return;
    info.moved = true;
    const p = Math.min(1, Math.max(0, delta / info.width));
    progress.set(p);
    near(p >= 0.92);
  }
  function cancel() {
    if (grip.current) ignore.current = true;
    reset();
  }
  // Handle Escape before the enclosing dialog's document-level dismiss.
  const abort = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === "Escape" && (armed || grip.current)) {
      e.preventDefault();
      e.stopPropagation();
      cancel();
    }
  });
  useEffect(() => {
    window.addEventListener("keydown", abort, true);
    return () => window.removeEventListener("keydown", abort, true);
  }, []);
  return (
    <button
      className="slide-commit"
      type="button"
      aria-label={armed ? "再按一次" + action : label}
      aria-describedby={help}
      aria-busy={loading || undefined}
      data-armed={armed || undefined}
      data-ready={ready || undefined}
      disabled={locked}
      onBlur={cancel}
      onKeyDown={(e) => {
        if (e.repeat && (e.key === " " || e.key === "Enter")) e.preventDefault();
      }}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0 || locked) return;
        ignore.current = false;
        const btn = e.currentTarget;
        btn.focus({ preventScroll: true });
        const box = btn.getBoundingClientRect();
        if (e.clientX > box.left + 48) return;
        btn.setPointerCapture(e.pointerId);
        progress.jump(0);
        grip.current = {
          pointer: e.pointerId,
          start: e.clientX,
          width: Math.max(1, box.width - 46),
          moved: false,
        };
      }}
      onPointerMove={move}
      onPointerUp={(e) => {
        const info = grip.current;
        if (!info || info.pointer !== e.pointerId) return;
        move(e);
        grip.current = null;
        if (!info.moved) return;
        ignore.current = true;
        const box = e.currentTarget.getBoundingClientRect();
        const accepted =
          !locked &&
          progress.get() >= 0.92 &&
          e.clientY >= box.top - 24 &&
          e.clientY <= box.bottom + 24;
        reset();
        if (accepted) onCommit();
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={() => {
        if (grip.current) cancel();
      }}
      onClick={(e) => {
        if ((ignore.current && e.detail !== 0) || locked) return;
        if (!armed) arm(true);
        else {
          reset();
          onCommit();
        }
      }}
    >
      <span id={help} hidden>
        從左向右滑到底，或按兩次{action}
      </span>
      <motion.span className="commit-copy" aria-live="polite" style={{ opacity }}>
        {loading ? "送出中" : armed ? "再按一次" + action : label}
      </motion.span>
      <span className="commit-track" aria-hidden>
        <motion.i style={{ left: track }}>
          {loading ? (
            <StatusMark status="running" size={19} />
          ) : armed || ready ? (
            <Check size={20} />
          ) : (
            <ChevronsRight size={20} />
          )}
        </motion.i>
      </span>
    </button>
  );
}
