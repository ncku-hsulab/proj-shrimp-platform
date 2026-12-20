import { useCallback, useLayoutEffect, useRef, type ComponentProps, type ReactNode } from "react";
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  useVelocity,
} from "motion/react";
import "./selection.css";

type Props = Omit<ComponentProps<"input">, "children" | "type" | "checked" | "defaultChecked"> & {
  checked: boolean;
  children?: ReactNode;
  tone?: "accent" | "amber";
};

function Choice({
  children,
  tone = "accent",
  className = "",
  mark,
  type = "checkbox",
  ...input
}: Props & {
  mark: ReactNode;
  type?: "radio" | "checkbox";
}) {
  const Element = children == null ? "span" : "label";
  return (
    <Element className={"spring-choice " + className} data-tone={tone} data-checked={input.checked}>
      <input {...input} type={type} />
      {mark}
      {children}
    </Element>
  );
}

// A real checkbox retains form validation, label clicks and keyboard handling.
// Keep the label intact. Field staff still need to read a checked option.
export function SpringCheck(props: Props) {
  return (
    <Choice
      {...props}
      mark={
        <span className="spring-box" aria-hidden>
          <svg viewBox="0 0 20 20" fill="none">
            <path
              d="m5 10 3.5 3.5 6.5-7"
              stroke="currentColor"
              strokeWidth={2.3}
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength={1}
            />
          </svg>
        </span>
      }
    />
  );
}

// Let the browser move focus and selection between radios with the same name.
export function JellyRadio(props: Props & { name: string; value: string | number }) {
  return (
    <Choice
      {...props}
      type="radio"
      // WebKit moves focus on arrow-down, but drops :focus-visible. The
      // matching keyup reaches the newly selected radio.
      onKeyUp={(e) => {
        if (e.key.startsWith("Arrow")) e.currentTarget.dataset.arrowFocus = "";
        props.onKeyUp?.(e);
      }}
      onBlur={(e) => {
        delete e.currentTarget.dataset.arrowFocus;
        props.onBlur?.(e);
      }}
      mark={<span className="spring-box jelly-radio" aria-hidden />}
    />
  );
}

const travel = 16;
const snap = { type: "spring", stiffness: 545, damping: 31, mass: 0.65 } as const;

export function SquishSwitch(props: Props) {
  const { checked } = props;
  const reduce = useReducedMotion();
  const position = useMotionValue(checked ? travel : 0);
  const velocity = useVelocity(position);
  const scaleX = useTransform(() => {
    if (reduce) return 1;
    const x = position.get();
    const room = Math.max(0, Math.min(x, travel - x)) / (travel / 2);
    return 1 + room * Math.min(0.22, Math.abs(velocity.get()) / 700);
  });
  const scaleY = useTransform(scaleX, (x) => 1 / Math.sqrt(x));
  const gesture = useRef<{ id: number; x: number; y: number; start: number; drag: boolean } | null>(
    null,
  );
  const consumed = useRef(false);
  const settle = useCallback(
    (target: boolean) => {
      const x = target ? travel : 0;
      if (reduce) position.jump(x);
      else void animate(position, x, snap);
    },
    [position, reduce],
  );

  function cancel(id: number) {
    if (gesture.current?.id !== id) return;
    gesture.current = null;
    settle(checked);
  }

  useLayoutEffect(() => {
    gesture.current = null;
    settle(checked);
    return () => position.stop();
  }, [checked, position, settle]);
  return (
    <Choice
      {...props}
      onPointerDown={(e) => {
        props.onPointerDown?.(e);
        if (e.defaultPrevented || !e.isPrimary || e.button !== 0) return;
        consumed.current = false;
        gesture.current = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          start: checked ? travel : 0,
          drag: false,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        props.onPointerMove?.(e);
        const g = gesture.current;
        if (!g || e.pointerId !== g.id) return;
        const dx = e.clientX - g.x;
        if (!g.drag) {
          const dy = Math.abs(e.clientY - g.y);
          if (dy > 7 && dy > Math.abs(dx)) {
            consumed.current = true;
            cancel(e.pointerId);
            return;
          }
          if (Math.abs(dx) < 5 || Math.abs(dx) < dy) return;
          g.drag = true;
          position.stop();
        }
        position.set(Math.max(0, Math.min(travel, g.start + dx)));
      }}
      onPointerUp={(e) => {
        props.onPointerUp?.(e);
        const g = gesture.current;
        if (!g || e.pointerId !== g.id) return;
        gesture.current = null;
        if (!g.drag) return;
        const next = g.start + e.clientX - g.x >= travel / 2;
        // A touch drag may or may not deliver a compatibility click. Route the
        // intent through the checkbox once and discard that follow-up click.
        settle(checked);
        if (next !== checked) e.currentTarget.click();
        consumed.current = true;
      }}
      onClickCapture={(e) => {
        if (consumed.current && e.detail > 0) {
          e.preventDefault();
          e.stopPropagation();
          consumed.current = false;
        } else props.onClickCapture?.(e);
      }}
      onPointerCancel={(e) => {
        props.onPointerCancel?.(e);
        cancel(e.pointerId);
      }}
      onLostPointerCapture={(e) => {
        props.onLostPointerCapture?.(e);
        cancel(e.pointerId);
      }}
      mark={
        <span className="squish-track" aria-hidden>
          <motion.span style={{ x: position, scaleX, scaleY }} />
        </span>
      }
    />
  );
}
