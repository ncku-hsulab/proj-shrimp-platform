import { useRef, useState } from "react";

// Mounted on demand. Finish the outgoing sheet and restore its focus before
// the next dialog mounts. Closing via a gesture or backdrop takes no action.
export function useSheetStep(close: () => void) {
  const [open, onOpenChange] = useState(true);
  const next = useRef<(() => void) | undefined>(undefined);
  function advance(action: () => void) {
    next.current = action;
    onOpenChange(false);
  }
  function onExited() {
    const action = next.current;
    next.current = undefined;
    close();
    action?.();
  }
  return { sheet: { open, onOpenChange, onExited }, advance };
}
