import { useSyncExternalStore } from "react";

const compact = "(max-width:960px)";
const snapshot = () => window.matchMedia(compact).matches;
function subscribe(notify: () => void) {
  const media = window.matchMedia(compact);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}
export function useCompact() {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
