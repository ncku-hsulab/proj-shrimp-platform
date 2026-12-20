import { useLayoutEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { PanelRightClose, PanelRightOpen } from "lucide-react";
import { Button, ScrollEdge, ScrollStart } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { shortDate, formatTime } from "@/lib/time";
import { PondPanel } from "./PondPanel";

// The keyboard follows an explicit toggle. Picking a pond on the map or in
// the list also reveals its panel, but must preserve focus on the pond.
export function useFieldInspector() {
  const [pinned, pin] = useWorkspaceState("pinPond", true);
  const restore = useRef(false);
  const show = useRef<HTMLButtonElement>(null);
  const hide = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (restore.current) (pinned ? hide : show).current?.focus({ preventScroll: true });
    restore.current = false;
  }, [pinned]);

  function toggle(e: MouseEvent<HTMLButtonElement>) {
    restore.current = e.detail === 0;
    pin(!pinned);
  }

  function control(close: boolean) {
    const name = close ? "收合池況" : "展開池況";
    return (
      <Button
        ref={close ? hide : show}
        inert={pinned !== close}
        size="sm"
        variant="ghost"
        className={close ? "icon-btn" : "icon-btn show-inspector"}
        aria-controls="pond-inspector"
        aria-expanded={pinned}
        aria-label={name}
        title={name}
        onClick={toggle}
      >
        {close ? <PanelRightClose size={17} /> : <PanelRightOpen size={17} />}
      </Button>
    );
  }
  return { pinned, pin, closeButton: control(true), openButton: control(false) };
}

export function FieldInspector({
  history,
  count,
  pinned,
  children,
}: {
  history?: ReactNode;
  count: number;
  pinned: boolean;
  children: ReactNode;
}) {
  const { board, site, selected } = useApp();
  const panel = useRef<HTMLDivElement>(null);
  const reviewing = !!history;
  useLayoutEffect(() => {
    const node = panel.current;
    if (!node) return;
    node.scrollTop = 0;
    node.removeAttribute("data-condensed");
    const update = () => {
      const compact = node.scrollTop > 38;
      if (compact !== node.hasAttribute("data-condensed"))
        node.toggleAttribute("data-condensed", compact);
    };
    node.addEventListener("scroll", update, { passive: true });
    return () => node.removeEventListener("scroll", update);
  }, [selected.code, site, reviewing]);

  return (
    <div
      className="field-detail"
      ref={panel}
      inert={!pinned}
      id="pond-inspector"
      data-scroll-restoration-id={"current-pond-" + site + "-" + selected.code}
    >
      <div className="find-pond">
        <div className="inspector-context">
          <span className="sync-time">
            {history ? (
              "回看 · 唯讀 · 台北時間"
            ) : (
              <>
                {count} 池 <i /> {shortDate(board.now)} {formatTime(board.now).slice(-5)} 更新
              </>
            )}
          </span>
          <strong aria-hidden="true">{selected.code}</strong>
        </div>
        {children}
      </div>
      <ScrollStart />
      {history ?? <PondPanel layout="inspector" />}
      <ScrollEdge />
    </div>
  );
}
