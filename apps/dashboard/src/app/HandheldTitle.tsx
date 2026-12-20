import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

const navSlot = () => document.getElementById("handheld-title");
function watchNav(update: () => void) {
  const observer = new MutationObserver(update);
  const header = document.querySelector(".app-bar");
  if (header) observer.observe(header, { childList: true });
  return () => observer.disconnect();
}

// Keep route-specific actions next to the home link.
export function HandheldTitle({ children }: { children: ReactNode }) {
  const slot = useSyncExternalStore(watchNav, navSlot, () => null);
  return slot ? createPortal(children, slot) : null;
}
