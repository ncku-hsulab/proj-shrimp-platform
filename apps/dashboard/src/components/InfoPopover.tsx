import { useId, useRef, useLayoutEffect, useState, type ReactNode } from "react";
import { Info, type LucideIcon } from "lucide-react";
import "./info-popover.css";

type Props = { label: string; icon?: LucideIcon; children: ReactNode };

export function InfoPopover({ label, icon: Icon = Info, children }: Props) {
  const id = useId();
  const anchor = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    if (!open) return;
    function place() {
      const popup = panel.current;
      if (!popup || !anchor.current) return;
      const rect = anchor.current.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > innerHeight) {
        popup.hidePopover();
        return;
      }
      const x = Math.max(
        10,
        Math.min(rect.right - popup.offsetWidth, innerWidth - popup.offsetWidth - 10),
      );
      const below = rect.bottom + popup.offsetHeight + 10 < innerHeight;
      popup.style.left = x + "px";
      popup.style.top =
        (below ? rect.bottom + 6 : Math.max(8, rect.top - popup.offsetHeight - 6)) + "px";
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);
  return (
    <>
      <button
        type="button"
        className="info-trigger"
        popoverTarget={id}
        ref={anchor}
        aria-label={label}
      >
        <Icon size={17} aria-hidden />
      </button>
      <div
        id={id}
        ref={panel}
        className="info-popover"
        popover="auto"
        role="note"
        aria-label={label}
        onToggle={(event) => setOpen(event.currentTarget.matches(":popover-open"))}
        data-positioned={open || undefined}
      >
        <strong>{label}</strong>
        {children}
      </div>
    </>
  );
}
