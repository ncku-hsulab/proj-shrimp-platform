import { useEffect, useRef, useState } from "react";
import { ClipboardPen, X } from "lucide-react";
import { Button, Reveal } from "@ui";
import type { Draft } from "./draft";
import { labels } from "./records";
import "./drafts.css";

type Props = {
  drafts: Record<string, Draft>;
  resume: (key: string) => void;
  drop: (key: string, id: string) => void;
};
export function BroodDrafts({ drafts, resume, drop }: Props) {
  const [open, setOpen] = useState(false);
  const [discard, confirm] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const entries = Object.entries(drafts).filter(([, d]) => d.dirty);
  function hide() {
    setOpen(false);
    confirm("");
  }
  useEffect(() => {
    if (!open) return;
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) hide();
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        hide();
        trigger.current?.focus();
      }
    }
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);
  if (!entries.length) return null;
  return (
    <div className="brood-drafts" ref={root}>
      <button
        type="button"
        ref={trigger}
        className="draft-count"
        aria-expanded={open}
        onClick={() => (open ? hide() : setOpen(true))}
      >
        <ClipboardPen size={15} />
        草稿 {entries.length}
      </button>
      <div className="draft-popup">
        <Reveal open={open}>
          <section aria-label="未完成的種蝦作業">
            {entries.map(([key, d]) => {
              const title = [d.tag, d.pond, labels[d.action]].filter(Boolean).join(" · ");
              return (
                <div key={d.id} className="draft-choice">
                  {discard === d.id ? (
                    <>
                      <span>放棄{title}？</span>
                      <Button size="sm" onClick={() => confirm("")}>
                        保留
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          confirm("");
                          if (entries.length === 1) hide();
                          drop(key, d.id);
                        }}
                      >
                        確定放棄
                      </Button>
                    </>
                  ) : (
                    <>
                      <button
                        className="draft-resume"
                        type="button"
                        onClick={() => {
                          hide();
                          resume(key);
                        }}
                      >
                        <strong>{title}</strong>
                        <small>{d.at.replace("T", " ")}　繼續填寫</small>
                      </button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={"放棄草稿 " + title}
                        onClick={() => confirm(d.id)}
                      >
                        <X size={16} />
                      </Button>
                    </>
                  )}
                </div>
              );
            })}
          </section>
        </Reveal>
      </div>
    </div>
  );
}
