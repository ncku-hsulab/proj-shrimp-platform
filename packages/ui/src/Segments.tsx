import { useLayoutEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import "./Segments.css";

export const slideSelection = { type: "spring", stiffness: 480, damping: 40, mass: 0.8 } as const;
export function ActiveSegment({ group }: { group?: string }) {
  return group ? (
    <motion.i
      aria-hidden="true"
      className="segment-thumb"
      layoutId={group}
      transition={slideSelection}
    />
  ) : (
    <i aria-hidden="true" className="segment-thumb" />
  );
}

type Item<T> = { value: T; label: ReactNode };
type Slot = { x: number; width: number };
type Drag = {
  id: number;
  start: number;
  y: number;
  slots: Slot[];
  source: number;
  active: boolean;
  target: number;
};

const buttonSlots = (el: HTMLFieldSetElement) =>
  Array.from(el.querySelectorAll("button"), (b) => ({ x: b.offsetLeft, width: b.offsetWidth }));
const middle = ({ x, width }: Slot) => x + width / 2;
const fill = (button: HTMLElement) => button.querySelector<HTMLElement>(".segment-thumb")!;

// The button always keeps its intrinsic width. Only the background stretches
// between the two measured edges, so neither icons nor text scale or shift.
function land(thumb: HTMLElement, before: Slot, after: Slot, line: boolean) {
  const delta = middle(before) - middle(after);
  if (!after.width || (Math.abs(delta) < 0.5 && before.width === after.width)) return;
  const stretch = Math.min(23, Math.abs(delta) * 0.26, Math.min(before.width, after.width) * 0.32);
  const frame = (offset: number, width: number, height: number) => {
    const x = offset + (after.width - width) / 2;
    return {
      width: width + "px",
      transform: "translateX(" + x + "px) scaleY(" + (line ? 1 : height) + ")",
    };
  };
  thumb.animate(
    [
      { ...frame(delta, before.width, 1), offset: 0, easing: "cubic-bezier(.3,0,.62,.58)" },
      {
        ...frame(delta * 0.4, before.width * 0.4 + after.width * 0.6 + stretch, 0.92),
        offset: 0.4,
        easing: "cubic-bezier(.29,.57,.51,1)",
      },
      {
        ...frame(0, after.width - Math.min(3, stretch * 0.16), 1.025),
        offset: 0.73,
        easing: "ease-out",
      },
      frame(0, after.width, 1),
    ],
    { duration: 290 },
  );
}

export function Segments<T extends string>({
  name,
  value,
  items,
  choose,
  group,
  floating,
  indicator = "pill",
}: {
  name: string;
  value: T;
  items: readonly Item<T>[];
  choose: (value: T) => void;
  group?: string;
  floating?: boolean;
  indicator?: "pill" | "line" | "capsule";
}) {
  const root = useRef<HTMLFieldSetElement>(null);
  const previous = useRef<HTMLButtonElement | null>(null);
  const departure = useRef<Slot | null>(null);
  const gesture = useRef<Drag | null>(null);
  const consumed = useRef(false);
  const reduce = useReducedMotion();
  const line = indicator === "line";

  // Changing map mode remounts the visualization and its controls in the
  // same React commit. Keep keyboard focus on that group's new selection.
  useLayoutEffect(() => {
    const row = root.current;
    if (!group || !row) return;
    return () => {
      if (!row.querySelector("button:focus-visible")) return;
      queueMicrotask(() => {
        if (document.activeElement !== document.body) return;
        document
          .querySelector<HTMLButtonElement>(
            '[data-segment-group="' + CSS.escape(group) + '"] button[aria-pressed="true"]',
          )
          ?.focus({ preventScroll: true });
      });
    };
  }, [group]);

  useLayoutEffect(() => {
    const active =
      root.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]') ?? null;
    const prior = previous.current;
    previous.current = active;
    if (prior === active) return;
    gesture.current = null;
    const from =
      departure.current ??
      (prior?.isConnected ? { x: prior.offsetLeft, width: prior.offsetWidth } : null);
    departure.current = null;
    // A group can move to another part of a page. Motion handles that remount.
    if (active && from && !reduce && !group) {
      land(fill(active), from, { x: active.offsetLeft, width: active.offsetWidth }, line);
    }
  }, [value, items, group, line, reduce]);

  function select(index: number) {
    const selected = items[index];
    if (!selected || selected.value === value) return;
    const active = previous.current;
    if (active?.isConnected && root.current && !reduce && !group) {
      const rect = fill(active).getBoundingClientRect();
      const frame = root.current.getBoundingClientRect();
      const scale = frame.width / root.current.offsetWidth || 1;
      departure.current = { x: (rect.x - frame.x) / scale, width: rect.width / scale };
    }
    choose(selected.value);
  }

  function start(e: PointerEvent<HTMLButtonElement>, index: number) {
    if (!e.isPrimary || e.button !== 0) return;
    consumed.current = false;
    if (!root.current || items[index].value !== value || items.length < 2) return;
    gesture.current = {
      id: e.pointerId,
      start: e.clientX,
      y: e.clientY,
      source: index,
      slots: buttonSlots(root.current),
      target: index,
      active: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function slide(e: PointerEvent<HTMLButtonElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.start;
    if (!g.active) {
      if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(e.clientY - g.y)) return;
      g.active = true;
      if (!group)
        fill(e.currentTarget)
          .getAnimations()
          .forEach((a) => a.cancel());
    }
    const origin = g.slots[g.source];
    const x = Math.max(middle(g.slots[0]), Math.min(middle(g.slots.at(-1)!), middle(origin) + dx));
    const right = g.slots.findIndex((slot) => middle(slot) >= x);
    const left = Math.max(0, right - 1);
    const a = g.slots[left],
      b = g.slots[right];
    const ratio = a === b ? 0 : (x - middle(a)) / (middle(b) - middle(a));
    g.target = ratio < 0.5 ? left : right;
    const width = a.width + (b.width - a.width) * ratio;
    const thumb = fill(e.currentTarget);
    thumb.style.width = width + "px";
    thumb.style.translate = x - origin.x - width / 2 + "px";
  }

  function finish(e: PointerEvent<HTMLButtonElement>, cancel = false) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    if (!g.active) return;
    consumed.current = true;
    const thumb = fill(e.currentTarget);
    const source = g.slots[g.source];
    const from = {
      x: source.x + parseFloat(thumb.style.translate),
      width: parseFloat(thumb.style.width),
    };
    if (!cancel) select(g.target);
    thumb.style.width = "";
    thumb.style.translate = "";
    if ((cancel || g.target === g.source) && !reduce) land(thumb, from, source, line);
  }

  return (
    <fieldset
      ref={root}
      className={floating ? "segments floating-tool" : "segments"}
      aria-label={name}
      data-indicator={indicator}
      data-segment-group={group}
    >
      {items.map((item, index) => (
        <button
          key={item.value}
          type="button"
          onPointerDown={(e) => start(e, index)}
          onPointerMove={slide}
          onPointerUp={(e) => finish(e)}
          onPointerCancel={(e) => finish(e, true)}
          onLostPointerCapture={(e) => finish(e, true)}
          onClick={(e) => {
            if (!consumed.current || e.detail === 0) select(index);
            consumed.current = false;
          }}
          onKeyDown={(e) => {
            if (e.altKey || e.metaKey || e.ctrlKey || e.nativeEvent.isComposing) return;
            const next =
              e.key === "ArrowLeft"
                ? Math.max(0, index - 1)
                : e.key === "ArrowRight"
                  ? Math.min(items.length - 1, index + 1)
                  : e.key === "Home"
                    ? 0
                    : e.key === "End"
                      ? items.length - 1
                      : -1;
            if (next < 0) return;
            e.preventDefault();
            root.current?.querySelectorAll("button")[next]?.focus({ preventScroll: true });
            select(next);
          }}
          aria-pressed={item.value === value}
        >
          {value === item.value && <ActiveSegment group={group} />}
          {item.label}
        </button>
      ))}
    </fieldset>
  );
}
