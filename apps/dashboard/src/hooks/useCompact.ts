import { useSyncExternalStore } from "react";

const compact = "(max-width:960px)";
// An A4 portrait print switches media queries to the paper width. Keep the
// screen layout alive, otherwise changing inspector unmounts the print portal.
let beforePrint: boolean | undefined;
const snapshot = () => beforePrint ?? window.matchMedia(compact).matches;
function subscribe(notify: () => void) {
  const media = window.matchMedia(compact);
  function freeze() {
    beforePrint ??= media.matches;
  }
  function restore() {
    beforePrint = undefined;
    notify();
  }
  window.addEventListener("beforeprint", freeze);
  window.addEventListener("afterprint", restore);
  media.addEventListener("change", notify);
  return () => {
    window.removeEventListener("beforeprint", freeze);
    window.removeEventListener("afterprint", restore);
    media.removeEventListener("change", notify);
  };
}
export function useCompact() {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
