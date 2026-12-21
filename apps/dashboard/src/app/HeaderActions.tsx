import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useCompact } from "@/hooks/useCompact";

type Slot = "header-back" | "header-title" | "header-actions";
function watchNav(update: () => void) {
  const observer = new MutationObserver(update);
  const header = document.querySelector(".app-bar");
  if (header) observer.observe(header, { childList: true });
  return () => observer.disconnect();
}
function useSlot(id: Slot) {
  const compact = useCompact();
  const slot = useSyncExternalStore(
    watchNav,
    () => document.getElementById(id),
    () => null,
  );
  return { compact, slot };
}

// On a phone the page's title, way back and actions share one bar, so the work
// itself starts right below it. Wider screens keep them in the page.
export function BarSlot({ id, children }: { id: Slot; children: ReactNode }) {
  const { compact, slot } = useSlot(id);
  if (!compact) return children;
  return slot ? createPortal(children, slot) : null;
}
export function PageTitle({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <BarSlot id="header-title">
      <h1 className={className}>{children}</h1>
    </BarSlot>
  );
}
export function HeaderActions({ children }: { children: ReactNode }) {
  const { slot } = useSlot("header-actions");
  return slot ? createPortal(children, slot) : null;
}
