import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { AutoHeight } from "@ui";
import { useCompact } from "@/hooks/useCompact";
import "./scope.css";

type Props = {
  label: string;
  site: ReactNode;
  pond?: string;
  period: string;
  detail: ReactNode;
  retry?: () => void;
  children: ReactNode;
};

// Keep one set of native controls across breakpoints. The filters own their
// values in the workspace, while disclosure state belongs to this page visit.
export function ReportScope({ label, site, pond, period, detail, retry, children }: Props) {
  const compact = useCompact();
  const [open, setOpen] = useState(false);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const controls = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const panel = controls.current;
    if (!panel || !compact || !open) return;
    function onKey(event: KeyboardEvent) {
      if (event.isComposing || event.defaultPrevented) return;
      const search = event.target instanceof HTMLInputElement && event.target.type === "search";
      if (event.key !== "Escape" && !(event.key === "Enter" && search)) return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
    }
    panel.addEventListener("keydown", onKey);
    return () => panel.removeEventListener("keydown", onKey);
  }, [compact, open]);

  return (
    <div className={"report-scope no-print" + (pond ? " sticky-edge" : "")} ref={controls}>
      <div className="scope-preview">
        <span className="scope-summary" id={id + "-summary"}>
          <span>
            {site}
            {pond && <strong>{pond}</strong>}
            <span className="scope-period">{period}</span>
          </span>
          <small>{detail}</small>
        </span>
        <button
          ref={trigger}
          className="scope-trigger"
          type="button"
          aria-label={"切換" + label}
          aria-expanded={open}
          aria-describedby={id + "-summary"}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          <SlidersHorizontal size={17} aria-hidden="true" />
          <ChevronDown size={17} aria-hidden="true" />
        </button>
      </div>
      <AutoHeight>
        <section id={id} aria-label={label} hidden={compact && !open} className="scope-fields">
          {children}
        </section>
      </AutoHeight>
      {retry && (
        <div className="warning" role="alert">
          更新失敗，暫時顯示上次讀取的資料。{" "}
          <button type="button" className="inline-link" onClick={retry}>
            重新讀取
          </button>
        </div>
      )}
    </div>
  );
}
