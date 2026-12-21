import * as Dialog from "@radix-ui/react-dialog";
import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type ReactElement,
} from "react";
import { position, setOrigin, type LayerKind } from "./placeLayer";
import "./picker.css";

type Props = {
  open: boolean;
  popupId?: string;
  change: (next: boolean) => void;
  label: string;
  kind: LayerKind;
  onClosed?: () => void;
  trigger: ReactElement;
  children: ReactNode;
};

export function PickerLayer({
  open,
  popupId,
  change,
  label,
  kind,
  trigger,
  children,
  onClosed,
}: Props) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  // Reopening before the previous exit finishes must discard the canceled
  // cursor, search text and calendar draft, and run Radix autofocus again.
  const [session, setSession] = useState({ open, id: 0 });
  if (session.open !== open) setSession({ open, id: session.id + (open ? 1 : 0) });
  // Focus can reach a newly mounted list before the parent dialog has
  // registered the nested layer. Escape belongs to the focused picker.
  const closeFocused = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.key !== "Escape" ||
      !(event.target instanceof Node) ||
      (!layer?.contains(event.target) && event.target !== anchor.current)
    )
      return;
    event.stopPropagation();
    if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
    event.preventDefault();
    if (open && !event.repeat) change(false);
  });
  useLayoutEffect(() => {
    if (!layer) return;
    const keydown = (event: KeyboardEvent) => closeFocused(event);
    window.addEventListener("keydown", keydown, true);
    return () => window.removeEventListener("keydown", keydown, true);
  }, [layer]);
  useEffect(() => {
    if (open || !layer) return;
    if (layer.contains(document.activeElement) || document.activeElement === document.body)
      anchor.current?.focus({ preventScroll: true });
  }, [open, layer]);
  useLayoutEffect(() => {
    const source = anchor.current;
    if (!source || !layer?.isConnected) return;
    if (!open) {
      if (kind === "menu")
        setOrigin(layer, source.getBoundingClientRect(), layer.offsetLeft, layer.offsetTop);
      return;
    }
    const refresh = () => position(layer, source, kind);
    refresh();
    const observer = new ResizeObserver(refresh);
    observer.observe(source);
    // A picker can be opened with the keyboard while its sheet is still
    // entering. A transform moves its trigger without firing ResizeObserver.
    const dialog = source.closest('[role="dialog"]');
    const motion = new MutationObserver(refresh);
    if (dialog) motion.observe(dialog, { attributes: true, attributeFilter: ["style"] });
    const view = window.visualViewport;
    let frame = 0;
    function resize() {
      refresh();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(refresh);
    }
    window.addEventListener("resize", resize);
    view?.addEventListener("resize", resize);
    view?.addEventListener("scroll", resize);
    return () => {
      observer.disconnect();
      motion.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      view?.removeEventListener("resize", resize);
      view?.removeEventListener("scroll", resize);
    };
  }, [open, kind, layer]);
  return (
    <Dialog.Root open={open} onOpenChange={change}>
      <Dialog.Trigger asChild ref={anchor}>
        {trigger}
      </Dialog.Trigger>
      <Dialog.Portal key={session.id}>
        <Dialog.Overlay className="picker-shade" />
        <Dialog.Content
          {...(popupId ? { id: popupId } : {})}
          className="picker-surface"
          inert={!open}
          ref={setLayer}
          data-kind={kind}
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            const el = e.currentTarget;
            if (el instanceof HTMLElement) {
              (el.querySelector<HTMLElement>("[data-picker-focus]") ?? el).focus({
                preventScroll: true,
              });
            }
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (document.activeElement === document.body)
              anchor.current?.focus({ preventScroll: true });
            if (anchor.current?.isConnected) onClosed?.();
          }}
        >
          <Dialog.Title className="sr-only">{label}</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// The browser still serializes and validates the form. Move invalid focus to the
// visible control, including in a form with multiple incomplete custom fields.
export function FormValue({
  name,
  value,
  required,
  disabled,
  reveal,
  invalid,
}: {
  name?: string;
  value: string;
  required?: boolean;
  disabled?: boolean;
  reveal: () => void;
  invalid?: string;
}) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    ref.current?.setCustomValidity(invalid ?? "");
  }, [invalid]);
  if (!name && !required && !invalid) return null;
  return (
    <input
      type="text"
      hidden
      id={id}
      ref={ref}
      name={name}
      value={value}
      disabled={disabled}
      required={required}
      onChange={() => {}}
      onInvalid={(e) => {
        e.preventDefault();
        const field = e.currentTarget;
        if (!field.form || field.form.querySelector(":invalid:not(fieldset)") === field) reveal();
      }}
    />
  );
}
