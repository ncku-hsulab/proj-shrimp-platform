import { type ReactNode, useId, useState } from "react";
import { Download, ChevronUp } from "lucide-react";
import { Button } from "@ui";

// Keep exporters mounted when the viewport changes, including during a download.
export function ExportTools({ children, extra }: { children: ReactNode; extra?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <div className="actions export-trigger no-print">
        {extra}
        <Button
          className="show-formats"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {open ? <ChevronUp size={17} /> : <Download size={17} />} 匯出
        </Button>
      </div>
      <div id={id} className="actions export-formats no-print" data-expanded={open}>
        {children}
      </div>
    </>
  );
}
