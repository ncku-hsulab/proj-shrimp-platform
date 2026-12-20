import { useId, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { motion, useReducedMotion, useSpring, useTransform, useVelocity } from "motion/react";
import { Minus, Plus, X } from "lucide-react";
import { stepAmount } from "./scrub";
import { clamp } from "./picker/position";
import "./liquid-gauge.css";

// The level represents the selected proportion, never a sensor measurement.
// Two damped curves respond to motion only. No canvas or idle render loop.
function Surface({ level }: { level: number }) {
  const reduce = useReducedMotion();
  const smooth = useSpring(level, { stiffness: 365, damping: 27, restDelta: 0.02 });
  const speed = useVelocity(smooth);
  useLayoutEffect(() => {
    if (reduce) smooth.jump(level);
    else smooth.set(level);
  }, [smooth, level, reduce]);
  function curve(y: number, tilt: number) {
    const roll = clamp(tilt, -Math.min(9, y, 120 - y), Math.min(9, y, 120 - y));
    return (
      "M0 " +
      (y - roll) +
      " C25 " +
      (y + roll * 1.3) +
      " 51 " +
      (y - roll * 1.3) +
      " 76 " +
      (y + roll) +
      " V120 H0Z"
    );
  }
  const front = useTransform(() =>
    curve(120 - 1.2 * clamp(smooth.get(), 0, 100), reduce ? 0 : speed.get() * 0.04),
  );
  const rear = useTransform(() =>
    curve(120 - 1.2 * clamp(smooth.get(), 0, 100), reduce ? 0 : -speed.get() * 0.026),
  );
  return (
    <svg width="76" height="120" viewBox="0 0 76 120" aria-hidden focusable="false">
      <motion.path d={rear} fill="currentColor" opacity=".46" />
      <motion.path d={front} fill="currentColor" />
      {Array.from({ length: 19 }, (_, i) => (
        <path
          key={i}
          d={"M6 " + (6 + i * 6) + "h" + ((i + 1) % 5 === 0 ? 14 : 5)}
          stroke="var(--gauge-tick)"
          opacity={(i + 1) % 5 === 0 ? 1 : 0.55}
          strokeLinecap="round"
          strokeWidth="1.6"
        />
      ))}
    </svg>
  );
}

export function LiquidGauge({
  value,
  onValueChange,
  name,
  label,
  disabled = false,
}: {
  value: string;
  onValueChange: (value: string) => void;
  name: string;
  label: string;
  disabled?: boolean;
}) {
  const [preview, show] = useState<number>();
  const drag = useRef<number | null>(null);
  const id = useId();
  const raw = preview === undefined ? value : String(preview);
  const level = clamp(Number(raw) || 0, 0, 100);
  const problem = raw !== "" && (!Number.isFinite(Number(raw)) || Number(raw) !== level);
  function ratio(e: PointerEvent<HTMLElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    return clamp(Math.round(((box.bottom - e.clientY) * 100) / box.height), 0, 100);
  }
  function cancel() {
    drag.current = null;
    show(undefined);
  }
  function nudge(amount: number) {
    onValueChange(stepAmount(value, 1, 0, amount, 100));
  }
  return (
    <div className="liquid-gauge">
      <div
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- Direct manipulation uses a calibrated, vertical SVG surface.
        role="slider"
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={level}
        aria-valuetext={raw ? raw + "%" : "未填"}
        aria-label={label + "刻度"}
        aria-disabled={disabled || undefined}
        tabIndex={disabled ? -1 : 0}
        data-dragging={preview !== undefined || undefined}
        onPointerDown={(e) => {
          if (
            !e.isPrimary ||
            e.button !== 0 ||
            disabled ||
            e.currentTarget.closest("fieldset:disabled")
          )
            return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = e.pointerId;
          show(ratio(e));
        }}
        onPointerMove={(e) => {
          if (e.pointerId === drag.current) show(ratio(e));
        }}
        onPointerUp={(e) => {
          if (e.pointerId !== drag.current) return;
          cancel();
          if (!disabled && !e.currentTarget.closest("fieldset:disabled"))
            onValueChange(String(ratio(e)));
        }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onKeyDown={(e) => {
          if (
            disabled ||
            e.currentTarget.closest("fieldset:disabled") ||
            e.ctrlKey ||
            e.altKey ||
            e.metaKey
          )
            return;
          const steps: Record<string, number> = {
            ArrowUp: 1,
            ArrowRight: 1,
            ArrowDown: -1,
            ArrowLeft: -1,
            PageUp: 10,
            PageDown: -10,
          };
          if (Object.hasOwn(steps, e.key)) nudge(steps[e.key]);
          else if (e.key === "Home" || e.key === "End")
            onValueChange(e.key === "Home" ? "0" : "100");
          else if (e.key === "Delete" || e.key === "Backspace") onValueChange("");
          else return;
          e.preventDefault();
        }}
      >
        <Surface level={level} />
        {raw && !problem && <i style={{ top: 100 - level + "%" }} aria-hidden />}
      </div>
      <div className="gauge-readout">
        <button
          disabled={disabled || !value || level <= 0}
          type="button"
          aria-label={"減少" + label}
          onClick={() => nudge(-1)}
        >
          <Minus size={17} />
        </button>
        <label>
          <input
            type="number"
            inputMode="decimal"
            name={name}
            style={{ width: Math.max(2.3, raw.length + 0.4) + "ch" }}
            aria-label={label + " %"}
            min={0}
            max={100}
            step="any"
            disabled={disabled}
            value={raw}
            placeholder="—"
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => onValueChange(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
              } else if (["ArrowUp", "ArrowDown"].includes(e.key)) {
                e.preventDefault();
                nudge(e.key === "ArrowUp" ? 1 : -1);
              }
            }}
            aria-invalid={problem || undefined}
            aria-describedby={problem ? id : undefined}
          />
          <span aria-hidden>%</span>
        </label>
        <button
          type="button"
          disabled={disabled || level >= 100}
          aria-label={"增加" + label}
          onClick={() => nudge(1)}
        >
          <Plus size={17} />
        </button>
        {problem && (
          <small role="alert" id={id}>
            請輸入 0 到 100
          </small>
        )}
        <button
          className="gauge-clear"
          type="button"
          aria-label={"清除" + label}
          disabled={disabled || !value}
          onClick={() => onValueChange("")}
        >
          <X size={14} aria-hidden />
          清除
        </button>
      </div>
    </div>
  );
}
