import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ClipboardPen, X } from "lucide-react";
import { Button, Reveal } from "@ui";
import "./draft-menu.css";

type DraftChoice = {
  id: string;
  title: string;
  when: string;
  resume?: () => void;
  discard: () => void;
};

type Props = { items: DraftChoice[]; label: string };

export function DraftMenu(props: Props) {
  return props.items.length ? <DraftPopup {...props} /> : null;
}

function DraftPopup({ items, label }: Props) {
  const [open, setOpen] = useState(false);
  const [confirming, confirm] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (confirming) keep.current?.focus({ preventScroll: true });
  }, [confirming]);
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
      if (e.key !== "Escape") return;
      hide();
      trigger.current?.focus();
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

  return (
    <div className="draft-menu" ref={root}>
      <button
        type="button"
        ref={trigger}
        className="draft-count"
        aria-expanded={open}
        onClick={() => (open ? hide() : setOpen(true))}
      >
        <ClipboardPen size={15} />
        草稿 {items.length}
      </button>
      <div className="draft-popup">
        <Reveal open={open}>
          <section aria-label={label}>
            {items.map(({ id, title, when, resume, discard }) => (
              <div key={id} className="draft-choice">
                {confirming === id ? (
                  <>
                    <span>放棄{title}？</span>
                    <Button
                      size="sm"
                      ref={keep}
                      onClick={() => {
                        confirm("");
                        trigger.current?.focus();
                      }}
                    >
                      保留
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        confirm("");
                        if (items.length === 1) {
                          hide();
                          root.current?.parentElement
                            ?.querySelector<HTMLElement>("input[type=search], :scope > button")
                            ?.focus();
                        } else trigger.current?.focus();
                        discard();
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
                      disabled={!resume}
                      onClick={() => {
                        hide();
                        trigger.current?.focus();
                        resume?.();
                      }}
                    >
                      <strong>{title}</strong>
                      <small>
                        {when.replace("T", " ")}　{resume ? "繼續填寫" : "暫不可續填"}
                      </small>
                    </button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={"放棄草稿 " + title}
                      onClick={() => confirm(id)}
                    >
                      <X size={16} />
                    </Button>
                  </>
                )}
              </div>
            ))}
          </section>
        </Reveal>
      </div>
    </div>
  );
}
