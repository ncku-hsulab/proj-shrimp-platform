import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

const navSlot = () => document.getElementById("handheld-title");
function watchNav(update: () => void) {
  const observer = new MutationObserver(update);
  const header = document.querySelector(".masthead");
  if (header) observer.observe(header, { childList: true });
  return () => observer.disconnect();
}

// The workspace header survives route changes, but only the field routes
// allocate a slot. Keep its title and actions in the active route's context.
export function HandheldTitle({ children }: { children: ReactNode }) {
  const slot = useSyncExternalStore(watchNav, navSlot, () => null);
  return slot ? createPortal(children, slot) : null;
}
