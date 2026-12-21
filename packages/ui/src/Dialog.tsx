import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import * as Radix from "@radix-ui/react-dialog";
import { ChevronLeft, X } from "lucide-react";
import { ScrollFade } from "@animate-ui/react/primitives/effects/scroll-fade";
import { type DialogOrigin } from "./useDialogOrigin";
import { useDialogMotion } from "./useDialogMotion";
import { useDialogFocus } from "./useDialogFocus";
import { useDialogSettle } from "./useDialogSettle";
import { DialogTextButton, useDialogScale } from "./DialogText";
import { Button } from "./Button";

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  busy?: boolean;
  wide?: boolean;
  drawer?: boolean;
  origin?: DialogOrigin;
  textSizeControl?: boolean;
  searchInput?: RefObject<HTMLInputElement | null>;
  onBack?: () => void;
  backLabel?: string;
  headerAction?: ReactNode;
  onExited?: () => void;
  // Name what the dialog is showing. A change of phase resizes the same
  // surface smoothly, for example from loading to a form.
  phase?: string;
}

const FooterSlot = createContext<HTMLElement | null>(null);
// Lets a form that appears later own the actions of the dialog around it.
export function DialogFooter({ children }: { children: ReactNode }) {
  const slot = useContext(FooterSlot);
  return slot ? createPortal(children, slot) : null;
}
export function Dialog(props: DialogProps) {
  const { open, onOpenChange, busy, onExited } = props;
  return (
    <Radix.Root
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <Radix.Portal forceMount>
        <AnimatePresence onExitComplete={onExited}>
          {open && <DialogLayer key="layer" {...props} />}
        </AnimatePresence>
      </Radix.Portal>
    </Radix.Root>
  );
}

// A nested sheet can receive focus before Radix transfers its document
// keydown listener. Register owners before autofocus so an early Escape
// addressed to the parent can be redirected without closing both sheets.
const escapeOwners = new WeakMap<Element, () => void>();

function DialogLayer({
  onOpenChange,
  title,
  description,
  children,
  footer,
  busy,
  wide,
  drawer,
  origin,
  headerAction,
  onBack,
  backLabel,
  textSizeControl,
  searchInput,
  phase,
}: DialogProps) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const scale = useDialogScale();
  const present = useIsPresent();
  const focus = useDialogFocus();
  const { panel, sheet, handle, scrim, style } = useDialogMotion(
    !!drawer,
    () => onOpenChange(false),
    busy,
    origin,
    !!searchInput,
  );
  useDialogSettle(panel, phase);
  useLayoutEffect(() => {
    const layer = panel.current;
    if (!layer) return;
    escapeOwners.set(layer, () => {
      if (present && !busy) onOpenChange(false);
    });
    return () => {
      escapeOwners.delete(layer);
    };
  }, [panel, present, busy, onOpenChange]);

  // Browsers can keep dispatching Enter to an inert button until the next
  // paint. Release it now and let Radix restore the opener after the exit.
  useLayoutEffect(() => {
    if (present) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && panel.current?.contains(active)) active.blur();
  }, [present, panel]);
  return (
    <Radix.Overlay forceMount asChild>
      <div
        className={searchInput ? "lookup-veil" : "dialog-veil"}
        {...focus.capture}
        data-drawer={drawer || undefined}
      >
        <motion.div
          className={searchInput ? "lookup-scrim" : "dialog-scrim"}
          aria-hidden="true"
          style={{ opacity: scrim }}
        />
        <Radix.Content
          forceMount
          asChild
          {...(description ? {} : { "aria-describedby": undefined })}
          onOpenAutoFocus={(event) => {
            focus.remember();
            if (searchInput) {
              event.preventDefault();
              searchInput.current?.focus({ preventScroll: true });
            } else if (sheet && event.currentTarget instanceof HTMLElement) {
              // Avoid summoning the software keyboard before the sheet settles.
              event.preventDefault();
              event.currentTarget.focus({ preventScroll: true });
            }
          }}
          onCloseAutoFocus={focus.restore}
          onEscapeKeyDown={(e) => {
            if (e.defaultPrevented) return;
            // An exiting sheet still owns its keystrokes, even after blur.
            if (
              !present ||
              panel.current?.inert ||
              e.repeat ||
              e.isComposing ||
              e.keyCode === 229
            ) {
              e.preventDefault();
              return;
            }
            const owner = e.target instanceof Element ? e.target.closest('[role="dialog"]') : null;
            if (owner && owner !== panel.current) {
              e.preventDefault();
              if (!owner.closest('[aria-hidden="true"]')) escapeOwners.get(owner)?.();
              return;
            }
            if (busy || panel.current?.closest('[aria-hidden="true"]')) {
              e.preventDefault();
            }
          }}
        >
          <motion.div
            ref={panel}
            inert={!present}
            data-linked={origin ? true : undefined}
            style={style}
            className={searchInput ? "lookup-sheet" : wide ? "dialog wide" : "dialog"}
          >
            {searchInput ? (
              <>
                <Radix.Title className="sr-only">{title}</Radix.Title>
                {children}
              </>
            ) : (
              <>
                <div aria-hidden="true" className="sheet-grip" {...handle} />
                <header className="dialog-head" {...handle}>
                  {onBack && (
                    <Button
                      className="icon-btn"
                      variant="ghost"
                      aria-label={backLabel ?? "返回"}
                      onClick={onBack}
                      disabled={busy}
                    >
                      <ChevronLeft size={18} />
                    </Button>
                  )}
                  <div>
                    <Radix.Title>
                      {origin && title.startsWith(origin.label) ? (
                        <>
                          <span className="dialog-key">{origin.label}</span>
                          <span>{title.slice(origin.label.length)}</span>
                        </>
                      ) : (
                        title
                      )}
                    </Radix.Title>
                    {description && <Radix.Description>{description}</Radix.Description>}
                  </div>
                  {textSizeControl && <DialogTextButton />}
                  {headerAction}
                  <Radix.Close asChild>
                    <Button className="icon-btn" variant="ghost" aria-label="關閉" disabled={busy}>
                      <X size={20} />
                    </Button>
                  </Radix.Close>
                </header>
                <ScrollFade
                  style={{ zoom: textSizeControl ? Number(scale) : undefined }}
                  size={14}
                  blur={0}
                  shrink={0}
                  className="dialog-body"
                >
                  <FooterSlot.Provider value={slot}>{children}</FooterSlot.Provider>
                </ScrollFade>
                {(footer || phase !== undefined) && (
                  <footer className="dialog-footer" ref={setSlot}>
                    {footer}
                  </footer>
                )}
              </>
            )}
          </motion.div>
        </Radix.Content>
      </div>
    </Radix.Overlay>
  );
}
