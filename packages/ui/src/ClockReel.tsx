import { useEffect, useEffectEvent, useRef, type KeyboardEvent, type RefObject } from "react";
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type MotionValue,
} from "motion/react";
import "./clock-reel.css";

const columns = [
  { label: "小時", unit: "時", count: 24 },
  { label: "分鐘", unit: "分", count: 60 },
  { label: "秒", unit: "秒", count: 60 },
];
const pad = (n: number) => String(n).padStart(2, "0");
const wrap = (n: number, size: number) => ((n % size) + size) % size;
const row = 44;
const slots = [-3, -2, -1, 0, 1, 2, 3];

// Recycle only the digits in the viewport. A slot changes its label while
// invisible on the far side of the cylinder, even when crossing midnight.
function Digit({
  position,
  slot,
  count,
}: {
  position: MotionValue<number>;
  slot: number;
  count: number;
}) {
  const offset = useTransform(position, (p) => wrap(slot - p + 3.5, 7) - 3.5);
  const text = useTransform(position, (p) =>
    pad(wrap(7 * Math.round((p - slot) / 7) + slot, count)),
  );
  const transform = useTransform(offset, (d) => {
    const angle = d * 0.39;
    const y = (Math.sin(angle) * row) / Math.sin(0.39);
    return (
      "translateY(" + y + "px) rotateX(" + -angle + "rad) scale(" + (1 - Math.abs(d) * 0.045) + ")"
    );
  });
  const opacity = useTransform(offset, [-3, -2, -1, 0, 1, 2, 3], [0, 0.28, 0.6, 1, 0.6, 0.28, 0]);
  return (
    <motion.span aria-hidden="true" style={{ transform, opacity }}>
      {text}
    </motion.span>
  );
}

interface SegmentProps {
  label: string;
  unit: string;
  count: number;
  value: number;
  pendingSeparatorRef: RefObject<boolean>;
  select: (n: number) => void;
}

function Segment({ label, unit, count, value, pendingSeparatorRef, select }: SegmentProps) {
  const position = useMotionValue(value);
  const reduced = useReducedMotion();
  const target = useRef(value);
  const node = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; start: number; origin: number; at: number } | null>(null);
  const digit = useRef<{ value: number; at: number } | null>(null);
  const wheel = useRef({ at: 0, pixels: 0 });

  function resetDigits() {
    digit.current = null;
    pendingSeparatorRef.current = false;
  }

  function settle(next: number) {
    target.current = next;
    const n = wrap(next, count);
    if (reduced) position.jump(next);
    else
      void animate(position, next, {
        type: "spring",
        stiffness: 440,
        damping: 39,
        restDelta: 0.002,
      });
    if (n !== value) select(n);
  }

  useEffect(() => {
    // A parent can explicitly reset the time (e.g. "現在").
    if (wrap(target.current, count) !== value) {
      drag.current = digit.current = null;
      pendingSeparatorRef.current = false;
      target.current = value;
      position.jump(value);
    }
  }, [position, count, value, pendingSeparatorRef]);

  const scroll = useEffectEvent((e: WheelEvent) => {
    if (e.ctrlKey || !e.deltaY || drag.current) return;
    e.preventDefault();
    const prev = wheel.current;
    if (e.timeStamp - prev.at > 180 || prev.pixels * e.deltaY < 0) prev.pixels = 0;
    prev.at = e.timeStamp;
    prev.pixels += e.deltaMode === 0 ? e.deltaY : Math.sign(e.deltaY) * row;
    if (Math.abs(prev.pixels) < row * 0.6) return;
    settle(target.current + Math.sign(prev.pixels));
    prev.pixels = 0;
    resetDigits();
  });
  useEffect(() => {
    const el = node.current!;
    el.addEventListener("wheel", scroll, { passive: false });
    return () => el.removeEventListener("wheel", scroll);
  }, []);

  function focusNeighbour(direction: 1 | -1, afterPair = false) {
    const next =
      direction > 0 ? node.current?.nextElementSibling : node.current?.previousElementSibling;
    if (next instanceof HTMLElement && next.getAttribute("role") === "spinbutton") {
      next.focus({ preventScroll: true });
      // Blur clears the previous column. Only the next column can absorb
      // a separator after two digits already moved the focus there.
      pendingSeparatorRef.current = afterPair;
    }
  }

  function keyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing || e.key === "Shift")
      return;
    const key = e.key.normalize("NFKC");
    const skip = pendingSeparatorRef.current && key === ":";
    pendingSeparatorRef.current = false;
    if (skip) {
      e.preventDefault();
      return;
    }
    const keys: Record<string, number> = {
      ArrowUp: 1,
      ArrowDown: -1,
      PageUp: 5,
      PageDown: -5,
      Home: -value,
      End: count - value - 1,
    };
    const first = digit.current;
    if (/^[0-9]$/.test(key)) {
      const n = Number(key);
      const pair = first && e.timeStamp - first.at < 1100 ? first.value * 10 + n : count;
      const next = pair < count ? pair : n;
      digit.current = pair < count ? null : { value: n, at: e.timeStamp };
      // Direct entry should not animate through every intermediate minute.
      const diff = wrap(next - value + count / 2, count) - count / 2;
      if (Math.abs(diff) > 3) position.jump(target.current + diff - Math.sign(diff));
      settle(target.current + diff);
      if (pair < count) focusNeighbour(1, true);
    } else if (key === "ArrowLeft" || key === "ArrowRight" || key === ":") {
      digit.current = null;
      focusNeighbour(key === "ArrowLeft" ? -1 : 1);
    } else if (Object.hasOwn(keys, key)) {
      digit.current = null;
      if (key === "Home" || key === "End") position.jump(value + keys[key]);
      settle(key === "Home" || key === "End" ? value + keys[key] : target.current + keys[key]);
    } else return;
    e.preventDefault();
  }

  return (
    <div
      className="clock-segment"
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- A draggable wheel needs child digits and no software keyboard.
      role="spinbutton"
      ref={node}
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={count - 1}
      aria-valuenow={value}
      aria-valuetext={pad(value) + unit}
      onKeyDown={keyDown}
      onBlur={resetDigits}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        resetDigits();
        position.stop();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = {
          id: e.pointerId,
          start: e.clientY,
          origin: position.get(),
          at: e.timeStamp,
        };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        d.at = e.timeStamp;
        position.set(d.origin + (d.start - e.clientY) / row);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        drag.current = null;
        if (Math.abs(d.start - e.clientY) < 6) {
          const box = e.currentTarget.getBoundingClientRect();
          settle(Math.round(d.origin + (e.clientY - box.y - box.height / 2) / row));
          return;
        }
        const speed = reduced || e.timeStamp - d.at > 75 ? 0 : position.getVelocity();
        const coast = Math.max(-7, Math.min(7, speed * 0.095));
        settle(Math.round(d.origin + (d.start - e.clientY) / row + coast));
      }}
      onLostPointerCapture={(e) => {
        if (drag.current?.id !== e.pointerId) return;
        drag.current = null;
        settle(target.current);
      }}
    >
      {slots.map((slot) => (
        <Digit key={slot} slot={slot} position={position} count={count} />
      ))}
      <b aria-hidden="true">{unit}</b>
    </div>
  );
}

// A time-of-day control. Rolling a unit never modifies another unit or the date.
export function ClockReel({
  value,
  onChange,
}: {
  value: string;
  onChange: (time: string) => void;
}) {
  const parts = value.split(":");
  const pendingSeparatorRef = useRef(false);
  return (
    <fieldset className="clock-reel" aria-label="時間">
      {columns.slice(0, parts.length).map((col, i) => (
        <Segment
          key={col.unit}
          {...col}
          value={Number(parts[i])}
          pendingSeparatorRef={pendingSeparatorRef}
          select={(next) => onChange(parts.with(i, pad(next)).join(":"))}
        />
      ))}
    </fieldset>
  );
}
