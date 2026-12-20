import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronRight, LibraryBig, Repeat2, type LucideIcon } from "lucide-react";
import type { CSSProperties } from "react";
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
  Icon,
  items,
  pending = 0,
  active,
}: {
  label: string;
  Icon: LucideIcon;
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
    if ((e.key === "Escape" || e.key === "ArrowLeft") && open) {
      e.preventDefault();
      show(false);
      trigger.current?.focus();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const step = e.key === "ArrowUp" ? -1 : 1;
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
        aria-label={label}
        data-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        className={"nav-link" + (selected ? " active" : "")}
        onClick={() => show(!open)}
      >
        <span className="nav-symbol" aria-hidden>
          <Icon size={18} />
        </span>
        <span className="nav-text">{label}</span>
        <span className="nav-caption" aria-hidden>
          {label === "交班與交接" ? "交接" : "資料"}
        </span>
        <ChevronRight className="group-arrow" size={14} aria-hidden />
        {pending > 0 && <span className="pending-dot" />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            id={id}
            className="bar-links"
            initial={{ opacity: 0, x: reduced ? 0 : -6, scale: reduced ? 1 : 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: reduced ? 0 : -5, scale: reduced ? 1 : 0.97 }}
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
  const links = browse ? dashboard : daily;
  const catalog = masters(site);
  const rows: readonly (readonly Destination[])[] = [
    ...links.map((link) => [link]),
    ...(browse ? [] : [handoffs, catalog]),
  ];
  // Position the single highlight in menu coordinates. Route scroll restoration
  // can move the document thousands of pixels during the same paint.
  const current = rows.findIndex((group) => group.some((item) => destinationPath(item) === active));
  return (
    <nav id="desktop-menu" aria-label={browse ? "分析導覽" : "作業導覽"} className="bar-tabs">
      {current >= 0 && (
        <span
          className="nav-current"
          aria-hidden
          style={{ "--position": current } as CSSProperties}
        />
      )}
      {links.map((item) => (
        <NavItem key={item.to} item={item} active={active} />
      ))}
      {!browse && (
        <>
          <MenuGroup
            Icon={Repeat2}
            label="交班與交接"
            items={handoffs}
            pending={pending}
            active={active}
          />
          <MenuGroup Icon={LibraryBig} label="基本資料" items={catalog} active={active} />
        </>
      )}
    </nav>
  );
}
