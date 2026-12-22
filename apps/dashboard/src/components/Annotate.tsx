import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Disclosure, Segments } from "@ui";
import { openQuestions, questionsAt, type OpenQuestion } from "@/lib/openQuestions";
import "./annotate.css";

const key = "field.notes";
const listeners = new Set<() => void>();
let visible: boolean | undefined;
function read() {
  if (visible === undefined)
    try {
      visible = localStorage.getItem(key) === "1";
    } catch {
      visible = false;
    }
  return visible;
}
function show(next: boolean) {
  visible = next;
  try {
    localStorage.setItem(key, next ? "1" : "0");
  } catch {
    /* Storage can be restricted in a webview. The choice lasts for this page. */
  }
  for (const notify of listeners) notify();
}
function watch(notify: () => void) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}
const useNotes = () => useSyncExternalStore(watch, read, () => false);

function Questions({ items }: { items: readonly OpenQuestion[] }) {
  return (
    <ul className="open-questions">
      {items.map((q) => (
        <li key={q.id}>
          <b>{q.ask}</b>
          <p>目前做法：{q.now}</p>
          {q.from && <small>出處：{q.from}</small>}
        </li>
      ))}
    </ul>
  );
}

// Wrap one element or page whose rule is still open. Nothing is added in normal
// use. With notes on, a dashed frame is drawn over it in the top layer, so the
// wrapped content keeps its size, its place and its own clicks.
// The child must render a single root element.
export function Annotate({ at, children }: { at: string; children: ReactNode }) {
  const on = useNotes();
  const items = questionsAt(at);
  return (
    <>
      {children}
      {on && items.length > 0 && <Frame items={items} />}
    </>
  );
}

const reach = 5;
type Box = { left: number; top: number; right: number; bottom: number };

// The part of the element a person can see, or nothing when it is scrolled
// away or behind an open dialog.
function seen(target: Element): Box | undefined {
  if (!target.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
  if (target.closest('[aria-hidden="true"], [inert]')) return;
  const own = target.getBoundingClientRect();
  const box = {
    left: Math.max(1, own.left - reach),
    top: Math.max(1, own.top - reach),
    right: Math.min(innerWidth - 1, own.right + reach),
    bottom: Math.min(innerHeight - 1, own.bottom + reach),
  };
  for (let el = target.parentElement; el && el !== document.body; el = el.parentElement) {
    if (getComputedStyle(el).overflowY === "visible") continue;
    const edge = el.getBoundingClientRect();
    box.left = Math.max(box.left, edge.left);
    box.top = Math.max(box.top, edge.top);
    box.right = Math.min(box.right, edge.right);
    box.bottom = Math.min(box.bottom, edge.bottom);
  }
  return box.right - box.left > 12 && box.bottom - box.top > 12 ? box : undefined;
}

// Beside the frame when there is room, so the note does not cover the fields.
function place(note: HTMLElement, box: Box) {
  const { offsetWidth: w, offsetHeight: h } = note;
  const gap = 8;
  const fitX = (x: number) => Math.max(gap, Math.min(x, innerWidth - w - gap));
  const fitY = (y: number) => Math.max(gap, Math.min(y, innerHeight - h - gap));
  let [x, y] = [fitX(box.left), innerHeight - h - gap];
  if (box.right + gap + w < innerWidth) [x, y] = [box.right + gap, fitY(box.top)];
  else if (box.left - gap - w > 0) [x, y] = [box.left - gap - w, fitY(box.top)];
  else if (box.bottom + gap + h < innerHeight) y = box.bottom + gap;
  else if (box.top - gap - h > 0) y = box.top - gap - h;
  note.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
}

function Frame({ items }: { items: readonly OpenQuestion[] }) {
  const id = useId();
  const layer = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const note = useRef<HTMLDivElement>(null);
  const [hovered, hover] = useState(false);
  const [pinned, pin] = useState(false);
  const open = hovered || pinned;

  useEffect(() => {
    const root = layer.current;
    if (!root) return;
    root.showPopover();
    let next = 0;
    // Follow the element through scrolling, dialogs and list motion. This only
    // runs while notes are on.
    function follow() {
      next = requestAnimationFrame(follow);
      const target = root?.previousElementSibling;
      const box = target && seen(target);
      root?.toggleAttribute("data-seen", !!box);
      if (!box || !frame.current) return;
      const { style } = frame.current;
      style.translate = `${box.left}px ${box.top}px`;
      style.width = box.right - box.left + "px";
      style.height = box.bottom - box.top + "px";
      if (note.current) place(note.current, box);
    }
    follow();
    function over(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      hover(!!root?.previousElementSibling?.contains(event.target as Node));
    }
    document.addEventListener("pointerover", over);
    return () => {
      cancelAnimationFrame(next);
      document.removeEventListener("pointerover", over);
    };
  }, []);

  return (
    <div ref={layer} popover="manual" className="annotation" data-open={open || undefined}>
      <div ref={frame} className="annotation-frame">
        {/* Touch and keyboard have no hover. A mouse never sees this button. */}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          aria-label={"待確認 " + items.length + " 項"}
          onClick={() => pin(!pinned)}
          onBlur={() => pin(false)}
        >
          ?
        </button>
      </div>
      {open && (
        <div ref={note} id={id} role="note" aria-label="待確認" className="annotation-note">
          <Questions items={items} />
        </div>
      )}
    </div>
  );
}

export function NotesPreference() {
  const on = useNotes();
  return (
    <>
      <div className="setting-line">
        <span>待確認註解</span>
        <Segments
          name="待確認註解"
          value={on ? "on" : "off"}
          items={[
            { value: "off", label: "隱藏" },
            { value: "on", label: "顯示" },
          ]}
          choose={(value) => show(value === "on")}
        />
      </div>
      {on && (
        <Disclosure label="要問場方的事" summary={openQuestions.length + " 項"}>
          <Questions items={openQuestions} />
        </Disclosure>
      )}
    </>
  );
}
