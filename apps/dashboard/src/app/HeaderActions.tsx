import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

const navSlot = () => document.getElementById("header-actions");
function watchNav(update: () => void) {
  const observer = new MutationObserver(update);
  const header = document.querySelector(".app-bar");
  if (header) observer.observe(header, { childList: true });
  return () => observer.disconnect();
}

// On mobile the route shares the top bar with the site switcher.
export function HeaderActions({ children }: { children: ReactNode }) {
  const slot = useSyncExternalStore(watchNav, navSlot, () => null);
  return slot ? createPortal(children, slot) : null;
}
