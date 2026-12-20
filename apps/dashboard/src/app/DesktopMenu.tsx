import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronDown } from "lucide-react";
import { slideSelection } from "@ui";
import { useApp } from "./context";
import {
  daily,
  dashboard,
  handoffs,
  masters,
  destinationPath,
  type Destination,
} from "./routing/destinations";
import { NavItem } from "./routing/NavItem";

function MenuGroup({
  label,
  items,
  pending = 0,
  active,
}: {
  label: string;
  items: readonly Destination[];
  pending?: number;
  active: string;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, show] = useState(false);
  const reduced = useReducedMotion();
  const selected = items.some((item) => destinationPath(item) === active);
  useEffect(() => {
    if (!open) return;
    function outside(e: Event) {
      if (e.target instanceof Node && !root.current?.contains(e.target)) show(false);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);
  function keys(e: KeyboardEvent) {
    if (e.key === "Escape" && open) {
      e.preventDefault();
      show(false);
      trigger.current?.focus();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const step = e.key === "ArrowDown" ? 1 : -1;
    show(true);
    requestAnimationFrame(() => {
      const links = Array.from(root.current?.querySelectorAll("a") ?? []);
      const here = links.findIndex((link) => link === document.activeElement);
      links[
        here < 0 ? (step > 0 ? 0 : links.length - 1) : (here + step + links.length) % links.length
      ]?.focus();
    });
  }
  return (
    <div className="bar-dropdown" ref={root}>
      <button
        ref={trigger}
        onKeyDown={keys}
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        className={"nav-link" + (selected ? " active" : "")}
        onClick={() => show(!open)}
      >
        {selected && (
          <motion.span
            layoutId="current-main"
            className="nav-current"
            transition={slideSelection}
          />
        )}
        <span>{label}</span>
        <ChevronDown size={14} />
        {pending > 0 && <span className="pending-dot" />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            id={id}
            className="bar-links"
            initial={{ opacity: 0, y: reduced ? 0 : -6, scale: reduced ? 1 : 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: reduced ? 0 : -5, scale: reduced ? 1 : 0.97 }}
            transition={{ duration: 0.2, ease: [0.2, 0.7, 0.25, 1] }}
          >
            {items.map((item) => (
              <NavItem
                key={item.to}
                item={item}
                surface="menu"
                active={active}
                pending={pending}
                onKeyDown={keys}
                onNavigate={() => show(false)}
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
export function DesktopMenu({ active, pending }: { active: string; pending: number }) {
  const { site, area } = useApp();
  const browse = area === "browse";
  return (
    <nav aria-label={browse ? "分析導覽" : "作業導覽"} className="bar-tabs">
      {(browse ? dashboard : daily).map((item) => (
        <NavItem key={item.to} item={item} active={active} />
      ))}
      {!browse && (
        <>
          <MenuGroup label="交班與交接" items={handoffs} pending={pending} active={active} />
          <MenuGroup label="基本資料" items={masters(site)} active={active} />
        </>
      )}
    </nav>
  );
}
