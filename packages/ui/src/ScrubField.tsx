import {
  memo,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type PointerEvent,
} from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { nudgeStep, scrubTicks, stepAmount } from "./scrub";
import "./scrub-field.css";

export { stepAmount } from "./scrub";

type Props = Omit<
  ComponentPropsWithoutRef<"input">,
  "min" | "max" | "type" | "value" | "defaultValue" | "onChange" | "step"
> & {
  value: string;
  onValueChange: (next: string) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  integer?: boolean;
  compact?: boolean;
  accelerate?: boolean;
  // Instrument readings have no default. Adjust only a transcribed value.
  requireReading?: boolean;
};

type Stroke = {
  id: number;
  start: number;
  y: number;
  base: string;
  value: string;
  step: number;
  accelerate: boolean;
  axis?: "x" | "y";
};

type Reading = { value: string; dx: number; limit: boolean; touch: boolean };

const difference = new Intl.NumberFormat("zh-TW", {
  maximumSignificantDigits: 10,
  signDisplay: "exceptZero",
  useGrouping: false,
});

// Scroll a short ruler under a fixed index. Larger strokes lift the marks
// trailing the index, giving feedback before the ten-step range kicks in.
const marks = Array.from({ length: 27 }, (_, i) => i - 13);
const Graduations = memo(function Graduations({ distance }: { distance: number }) {
  const shift = distance % 30;
  const trail = Math.sign(distance) * 8;
  const height = Math.min(4, Math.abs(distance) / 17);
  const path = marks
    .map((i) => {
      const x = i * 6 - shift;
      const rise = height * Math.max(0, 1 - Math.abs(x + trail) / 14);
      return "M" + (48 + x) + " 10v-" + ((i % 5 ? 2.5 : 5) + rise);
    })
    .join("");
  return (
    <svg
      className="scrub-scale"
      viewBox="0 0 96 12"
      aria-hidden
      focusable="false"
      preserveAspectRatio="xMidYMid slice"
    >
      <path
        className="scrub-ticks"
        d={path}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path d="M48 10V2" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
});

export function ScrubField({
  value,
  onValueChange,
  min = 0,
  max,
  step = 1,
  unit,
  integer = false,
  compact = false,
  accelerate = true,
  requireReading = false,
  onKeyDown,
  onFocus,
  disabled,
  readOnly,
  ...input
}: Props) {
  const help = useId();
  const reduce = useReducedMotion();
  const stroke = useRef<Stroke | null>(null);
  const [preview, setPreview] = useState<Reading>();
  const active = !!preview;
  const display = preview?.value ?? value;
  const emptyReading = requireReading && !value;
  const hint =
    !preview || preview.touch || !value || preview.limit
      ? display
      : difference.format(Number(display) - Number(value));
  const cancel = () => {
    stroke.current = null;
    setPreview(undefined);
  };

  // Escape during a gesture cancels just that gesture, even in a modal sheet.
  useEffect(() => {
    if (!active) return;
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        cancel();
      }
    }
    window.addEventListener("keydown", escape, true);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("blur", cancel);
    };
  }, [active]);

  function start(event: PointerEvent<HTMLInputElement>) {
    const field = event.currentTarget;
    if (
      stroke.current ||
      emptyReading ||
      event.button !== 0 ||
      !event.isPrimary ||
      field.matches(":disabled") ||
      readOnly
    )
      return;
    // Reserve tap for typing. A horizontal drag must not summon the keyboard.
    event.preventDefault();
    field.setPointerCapture(event.pointerId);
    stroke.current = {
      id: event.pointerId,
      start: event.clientX,
      y: event.clientY,
      base: value,
      value,
      step: nudgeStep(step, integer, event.shiftKey, event.altKey),
      accelerate: accelerate && !event.altKey && !event.shiftKey,
    };
  }
  function move(event: PointerEvent<HTMLInputElement>) {
    const drag = stroke.current;
    if (!drag || drag.id !== event.pointerId || drag.axis === "y") return;
    const x = event.clientX - drag.start;
    const y = event.clientY - drag.y;
    const slack = event.pointerType === "touch" ? 8 : 4;
    if (!drag.axis) {
      if (Math.max(Math.abs(x), Math.abs(y)) < slack) return;
      drag.axis = Math.abs(x) > Math.abs(y) * 1.2 ? "x" : "y";
      if (drag.axis === "y") return;
      if (event.pointerType === "mouse") event.currentTarget.focus({ preventScroll: true });
      else if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    }
    const dx = Math.sign(x) * Math.max(0, Math.abs(x) - slack + 3);
    const ticks = scrubTicks(dx, drag.accelerate);
    drag.value = stepAmount(drag.base, drag.step, min, ticks, max);
    const limit =
      (ticks < 0 && Number(drag.value) <= min) || (ticks > 0 && Number(drag.value) === max);
    setPreview({ value: drag.value, dx, limit, touch: event.pointerType !== "mouse" });
  }
  function end(event: PointerEvent<HTMLInputElement>) {
    const drag = stroke.current;
    if (!drag || drag.id !== event.pointerId) return;
    const field = event.currentTarget;
    cancel();
    if (field.matches(":disabled") || readOnly || value !== drag.base) return;
    if (drag.axis === "x") {
      if (drag.value !== value) onValueChange(drag.value);
    } else if (!drag.axis) {
      field.focus();
      field.select();
    }
  }
  function abort(event: PointerEvent<HTMLInputElement>) {
    if (stroke.current?.id === event.pointerId) cancel();
  }
  return (
    <span
      className="scrub-field"
      data-compact={compact || undefined}
      data-reading={requireReading || undefined}
      data-dragging={active || undefined}
      data-limit={preview?.limit || undefined}
    >
      <input
        autoComplete="off"
        {...input}
        disabled={disabled}
        readOnly={readOnly}
        type="number"
        step={integer ? 1 : "any"}
        inputMode={integer ? "numeric" : "decimal"}
        min={min}
        max={max}
        value={display}
        aria-describedby={[input["aria-describedby"], help].filter(Boolean).join(" ")}
        onChange={(e) => onValueChange(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (active) return e.preventDefault();
          onKeyDown?.(e);
          if (e.defaultPrevented || e.nativeEvent.isComposing || readOnly || e.metaKey || e.ctrlKey)
            return;
          const tick = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 };
          if (!Object.hasOwn(tick, e.key)) return;
          e.preventDefault();
          if (emptyReading) return;
          const delta = nudgeStep(step, integer, e.shiftKey, e.altKey);
          const next = stepAmount(value, delta, min, tick[e.key as keyof typeof tick], max);
          if (next !== value) onValueChange(next);
        }}
        onFocus={(event) => {
          event.currentTarget.select();
          onFocus?.(event);
        }}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={abort}
        onLostPointerCapture={abort}
      />
      {!emptyReading && <Graduations distance={reduce ? 0 : (preview?.dx ?? 0)} />}
      <AnimatePresence initial={false}>
        {preview && (
          <motion.span
            aria-hidden
            className="scrub-preview"
            data-inline={
              (!preview.touch && display.length + hint.length + (unit?.length ?? 0) <= 10) ||
              undefined
            }
            initial={{ y: 6, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 5, opacity: 0 }}
            transition={{ duration: reduce ? 0 : 0.13, ease: [0.2, 0.75, 0.32, 1] }}
          >
            {hint || "—"}
            {display && unit && <small>{unit}</small>}
          </motion.span>
        )}
      </AnimatePresence>
      <span id={help} hidden>
        {unit && "單位 " + unit + "。"}
        {emptyReading
          ? "輸入讀值後可左右滑動微調。"
          : "點一下輸入，左右滑動調整。上下鍵微調，換頁鍵一次調整十格。"}
      </span>
    </span>
  );
}
