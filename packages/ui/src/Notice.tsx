import {
  animate,
  AnimatePresence,
  motion,
  useIsPresent,
  useMotionValue,
  useReducedMotion,
} from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { StatusMark, type Status } from "./StatusMark";

type Tone = Exclude<Status, "running">;
type Message = { id: number; message: string; tone: Tone };
type Dismiss = (id: number) => void;
export type Notify = (message: string, tone?: Tone) => void;

export function useNotice() {
  const [current, set] = useState<Message>();
  const id = useRef(0);
  const notice = useCallback<Notify>((message, tone = "success") => {
    set({ id: ++id.current, message, tone });
  }, []);
  // A late exit must not cancel a newer message, even if its text is identical.
  const dismiss = useCallback<Dismiss>((key) => {
    set((item) => (item?.id === key ? undefined : item));
  }, []);
  return { current, dismiss, notice };
}

export function Notice({ current, dismiss }: { current?: Message; dismiss: Dismiss }) {
  return (
    <AnimatePresence mode="wait">
      {current && <MessageBar key={current.id} item={current} dismiss={dismiss} />}
    </AnimatePresence>
  );
}

function MessageBar({ item, dismiss }: { item: Message; dismiss: Dismiss }) {
  const { id, message, tone } = item;
  const present = useIsPresent();
  const reduce = useReducedMotion();
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [holding, setHolding] = useState(false);
  const [hidden, setHidden] = useState(() => typeof document !== "undefined" && document.hidden);
  const remaining = useMotionValue(1);
  const paused = !present || hover || focused || dragging || holding || hidden;
  const duration = Math.max(tone === "error" ? 8 : 4.5, Math.min(message.length / 9, 12));

  useEffect(() => {
    const sync = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);
  useEffect(() => {
    if (paused) return;
    // This line shows the remaining reading time only, never save progress.
    const countdown = animate(remaining, 0, {
      duration: duration * remaining.get(),
      ease: "linear",
      onComplete: () => dismiss(id),
    });
    return () => countdown.stop();
  }, [remaining, paused, id, duration, dismiss]);

  return (
    <motion.div
      className="toast"
      data-tone={tone}
      aria-hidden={!present || undefined}
      initial={{ opacity: 0, y: reduce ? 0 : 18 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: reduce ? 0 : 54 }}
      transition={{ duration: reduce ? 0.08 : 0.23, ease: [0.19, 0.84, 0.24, 1] }}
      drag="y"
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0.1, bottom: 0.72 }}
      dragMomentum={false}
      dragTransition={{ bounceDamping: 35, bounceStiffness: 550 }}
      onDragStart={() => setDragging(true)}
      onDragEnd={(_, { offset, velocity }) => {
        setDragging(false);
        if (offset.y >= 28 || (offset.y > 12 && velocity.y > 420)) dismiss(id);
      }}
      onPointerDown={(e) => {
        if (e.pointerType === "touch") setHolding(true);
      }}
      onPointerUp={() => setHolding(false)}
      onPointerCancel={() => setHolding(false)}
      onHoverStart={() => setHover(true)}
      onHoverEnd={() => setHover(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <StatusMark status={tone} size={21} />
      <span className="toast-text" role={tone === "error" ? "alert" : "status"} aria-atomic="true">
        {message}
      </span>
      <button
        type="button"
        aria-label="關閉通知"
        disabled={!present}
        onClick={() => dismiss(id)}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.stopPropagation();
          dismiss(id);
        }}
      >
        <X size={16} aria-hidden />
      </button>
      {!reduce && (
        <span className="toast-track" aria-hidden>
          <motion.span style={{ scaleX: remaining }} />
        </span>
      )}
    </motion.div>
  );
}
