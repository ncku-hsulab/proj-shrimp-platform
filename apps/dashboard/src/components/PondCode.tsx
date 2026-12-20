import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "motion/react";
import { pondLayout, type PlanSite, type PondSlot } from "@/features/map/geometry";
import { survey } from "@/features/map/survey";
import { sites } from "@/lib/farm";
import "./pond-code.css";

const layouts = {
  annan: new Map(pondLayout.annan.map((p) => [p.code, p])),
  hualien: new Map(pondLayout.hualien.map((p) => [p.code, p])),
};
type Place = { x: number; y: number; above: boolean; maxHeight: number };
function locate(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  const below = innerHeight - r.bottom;
  const above = below < 260 && r.top > below;
  return {
    x: Math.max(10, Math.min(innerWidth - 274, r.left + r.width / 2 - 132)),
    y: above ? r.top - 10 : r.bottom + 10,
    maxHeight: (above ? r.top : below) - 20,
    above,
  };
}
function Preview({ site, slot, place }: { site: PlanSite; slot: PondSlot; place: Place }) {
  const reduced = useReducedMotion();
  return createPortal(
    <motion.div
      className="pond-location"
      aria-hidden="true"
      style={{
        top: place.y,
        left: place.x,
        maxHeight: place.maxHeight,
        translate: place.above ? "0 -100%" : undefined,
      }}
      initial={reduced ? false : { opacity: 0, y: place.above ? 5 : -5 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.15 }}
    >
      <header>
        <strong>{slot.code}</strong>
        {sites[site]} · {slot.zone}
      </header>
      <svg viewBox="0 0 1810 1380" fill="none">
        {survey[site].walls.map(([x, y, u, v], i) => (
          <path
            key={i}
            d={`M${x} ${y}L${u} ${v}`}
            stroke="currentColor"
            strokeOpacity=".35"
            strokeWidth="10"
          />
        ))}
        {pondLayout[site].map((p) => (
          <rect
            key={p.code}
            x={p.x - p.width / 2}
            y={p.y - p.height / 2}
            width={p.width}
            height={p.height}
            rx={p.radius}
            fill={slot === p ? "var(--accent)" : "currentColor"}
            opacity={slot === p ? 1 : 0.26}
          />
        ))}
        <circle
          cx={slot.x}
          cy={slot.y}
          r={Math.max(55, slot.radius + 14)}
          stroke="var(--accent)"
          strokeWidth="15"
        />
      </svg>
    </motion.div>,
    document.body,
  );
}

// Historical rows can refer to another site. Infer only unambiguous codes.
export function PondCode({
  site,
  code,
  children,
}: {
  site?: PlanSite;
  code: string;
  children?: ReactNode;
}) {
  const resolved =
    site ??
    (layouts.annan.has(code) === layouts.hualien.has(code)
      ? undefined
      : layouts.annan.has(code)
        ? "annan"
        : "hualien");
  const slot = resolved && layouts[resolved].get(code);
  const [place, set] = useState<Place>();
  const timer = useRef<number>(undefined);
  const touch = useRef<{ x: number; y: number; active: boolean }>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  function close() {
    clearTimeout(timer.current);
    touch.current = undefined;
    set(undefined);
  }
  useEffect(() => {
    if (!place) return;
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      close();
    }
    // A preview gesture on a code inside a button must not open the parent.
    function suppressTap(event: MouseEvent) {
      if (touch.current?.active && event.detail > 0) {
        event.stopPropagation();
        event.preventDefault();
      }
    }
    window.addEventListener("click", suppressTap, true);
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("click", suppressTap, true);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", escape, true);
    };
  }, [place]);
  if (!slot || !resolved) return <>{children ?? code}</>;
  return (
    <span
      className="pond-code"
      data-pond={code}
      onPointerEnter={(e) => {
        if (e.pointerType === "touch") return;
        const el = e.currentTarget;
        clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          if (el.isConnected && el.matches(":hover")) set(locate(el));
        }, 310);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== "touch") close();
      }}
      onPointerDown={(e) => {
        close();
        if (e.pointerType !== "touch" || !e.isPrimary) return;
        const el = e.currentTarget;
        touch.current = { x: e.clientX, y: e.clientY, active: false };
        timer.current = window.setTimeout(() => {
          if (!el.isConnected || !touch.current) return;
          touch.current.active = true;
          set(locate(el));
        }, 420);
      }}
      onPointerMove={(e) => {
        const press = touch.current;
        if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) close();
      }}
      onPointerUp={() => {
        if (!touch.current) return;
        if (!touch.current.active) return close();
        timer.current = window.setTimeout(close, 2200);
      }}
      onPointerCancel={close}
    >
      {children ?? code}
      {place && <Preview site={resolved} slot={slot} place={place} />}
    </span>
  );
}
