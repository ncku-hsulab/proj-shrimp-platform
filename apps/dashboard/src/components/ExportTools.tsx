import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Download, ChevronDown } from "lucide-react";
import { Button } from "@ui";
import "./export-tools.css";

// A disclosure, not a route. Export controls must stay mounted until the
// workbook finishes, even after the user dismisses the list.
export function ExportTools({ children, extra }: { children: ReactNode; extra?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const close = () => {
    trigger.current?.focus({ preventScroll: true });
    setOpen(false);
  };
  useEffect(() => {
    if (!open) return;
    function outside(event: Event) {
      if (event.target instanceof Node && !box.current?.contains(event.target)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      close();
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <>
      {extra}
      <div className="file-export no-print" ref={box}>
        <Button
          ref={trigger}
          className="show-formats"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          <Download size={16} aria-hidden="true" />
          匯出
          <ChevronDown size={13} aria-hidden="true" />
        </Button>
        <div
          id={id}
          className="file-options"
          inert={!open}
          onClickCapture={(event) => {
            if (event.target instanceof Element && event.target.closest("button:enabled")) close();
          }}
        >
          {children}
        </div>
      </div>
    </>
  );
}
