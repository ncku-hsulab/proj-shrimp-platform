import { useRef } from "react";

type Opener = HTMLElement | SVGElement;

// The software keyboard can shrink and pan the visual viewport while fixed
// elements still use the original layout viewport. Keep changes on the portal
// so the map behind it retains its zoom and scroll position.
function visibleViewport(node: HTMLDivElement | null) {
  const viewport = window.visualViewport;
  if (!node || !viewport) return;
  let pending = 0;
  const update = () => {
    const keyboard =
      Math.abs(viewport.scale - 1) < 0.01 && viewport.height < window.innerHeight - 1;
    node.toggleAttribute("data-keyboard", keyboard);
    node.toggleAttribute("data-short", keyboard && viewport.height < 245);
    if (!keyboard) {
      node.style.removeProperty("--overlay-height");
      node.style.removeProperty("--overlay-top");
      return;
    }
    node.style.setProperty("--overlay-height", viewport.height + "px");
    node.style.setProperty("--overlay-top", Math.max(0, viewport.offsetTop) + "px");
    const active = document.activeElement;
    const body = active?.closest(".dialog-body");
    if (body && active && node.contains(active)) {
      const box = body.getBoundingClientRect();
      const field = active.getBoundingClientRect();
      if (field.bottom > box.bottom - 12) body.scrollTop += field.bottom - box.bottom + 12;
      else if (field.top < box.top + 12) body.scrollTop += field.top - box.top - 12;
    }
  };
  function schedule() {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(update);
  }
  update();
  viewport.addEventListener("resize", schedule);
  viewport.addEventListener("scroll", schedule);
  node.addEventListener("focusin", schedule);
  return () => {
    cancelAnimationFrame(pending);
    viewport.removeEventListener("resize", schedule);
    viewport.removeEventListener("scroll", schedule);
    node.removeEventListener("focusin", schedule);
  };
}

// A focused text input can transfer :focus-visible to an unrelated button on
// touch dismissal. Keep the actual focus return, style only keyboard returns.
export function useDialogFocus() {
  const opener = useRef<Opener | null>(null);
  const pointing = useRef(false);
  function remember() {
    const active = document.activeElement;
    opener.current = active instanceof HTMLElement || active instanceof SVGElement ? active : null;
    pointing.current = false;
  }
  function restore(event: Event) {
    event.preventDefault();
    const target = opener.current;
    if (
      !target?.isConnected ||
      document.activeElement !== document.body ||
      target === document.body
    )
      return;
    target.focus({ preventScroll: true });
    if (!pointing.current || !target.matches(":focus-visible")) return;
    target.dataset.pointerReturn = "";
    const clear = () => {
      delete target.dataset.pointerReturn;
      target.removeEventListener("blur", clear);
      target.removeEventListener("keydown", clear);
    };
    target.addEventListener("blur", clear);
    target.addEventListener("keydown", clear);
  }
  return {
    remember,
    restore,
    capture: {
      ref: visibleViewport,
      onPointerDownCapture: () => {
        pointing.current = true;
      },
      onKeyDownCapture: () => {
        pointing.current = false;
      },
    },
  };
}
