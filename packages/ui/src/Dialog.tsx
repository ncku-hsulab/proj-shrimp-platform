import { useRef, type ReactNode } from "react";
import { AnimatePresence, motion, useDragControls, useReducedMotion } from "motion/react";
import * as Radix from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { slideSelection } from "./Segments";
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
  surfaceId?: string;
  onExited?: () => void;
}
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  busy,
  wide,
  surfaceId,
  onExited,
}: DialogProps) {
  const sheet = useDragControls();
  const reduced = useReducedMotion();
  // Read the form factor on presentation. Resizing an open sheet only needs CSS.
  const handheld =
    open && typeof window !== "undefined" && window.matchMedia("(max-width:600px)").matches;
  const shift = reduced ? 0 : handheld ? Math.min(180, window.innerHeight * 0.24) : 12;
  const shrink = handheld || reduced ? 1 : 0.989;
  const opener = useRef<HTMLElement | SVGElement | null>(null);
  return (
    <Radix.Root
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <Radix.Portal forceMount>
        <AnimatePresence onExitComplete={onExited}>
          {open && (
            <Radix.Overlay forceMount asChild key="veil">
              <motion.div
                className="dialog-veil"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
              >
                <Radix.Content
                  forceMount
                  asChild
                  {...(description ? {} : { "aria-describedby": undefined })}
                  onOpenAutoFocus={(event) => {
                    const active = document.activeElement;
                    opener.current =
                      active instanceof HTMLElement || active instanceof SVGElement ? active : null;
                    if (handheld && event.currentTarget instanceof HTMLElement) {
                      // Avoid summoning the software keyboard before the sheet settles.
                      event.preventDefault();
                      event.currentTarget.focus({ preventScroll: true });
                    }
                  }}
                  onCloseAutoFocus={(e) => {
                    // Controlled dialogs have no Radix.Trigger. A replacement
                    // dialog or a route change can take focus during the exit.
                    e.preventDefault();
                    const target = opener.current;
                    if (target?.isConnected && document.activeElement === document.body) {
                      target.focus({ preventScroll: true });
                    }
                  }}
                  onEscapeKeyDown={(e) => {
                    if (busy) e.preventDefault();
                  }}
                >
                  <motion.div
                    drag="y"
                    dragControls={sheet}
                    dragListener={false}
                    dragConstraints={{ top: 0, bottom: 0 }}
                    dragMomentum={false}
                    dragElastic={{ top: 0, bottom: 0.6 }}
                    onDragEnd={(_, info) => {
                      if (
                        !busy &&
                        (info.offset.y > 90 || (info.offset.y > 30 && info.velocity.y > 550))
                      )
                        onOpenChange(false);
                    }}
                    className={wide ? "dialog wide" : "dialog"}
                    initial={{ opacity: 0, y: shift, scale: shrink }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{
                      opacity: 0,
                      y: shift,
                      scale: shrink,
                      transition: { duration: reduced ? 0.08 : 0.18, ease: [0.32, 0, 0.68, 1] },
                    }}
                    transition={{
                      duration: reduced ? 0.08 : handheld ? 0.3 : 0.18,
                      ease: [0.16, 0.9, 0.26, 1],
                      opacity: { duration: 0.12 },
                    }}
                  >
                    {surfaceId && (
                      <motion.span
                        aria-hidden="true"
                        className="dialog-surface"
                        layoutId={surfaceId}
                        transition={slideSelection}
                      />
                    )}
                    <div
                      aria-hidden="true"
                      className="sheet-grip"
                      onPointerDown={(e) => {
                        if (!busy) sheet.start(e);
                      }}
                    />
                    <header className="dialog-head">
                      <div>
                        <Radix.Title>{title}</Radix.Title>
                        {description && <Radix.Description>{description}</Radix.Description>}
                      </div>
                      <Radix.Close asChild>
                        <Button
                          className="icon-btn"
                          variant="ghost"
                          aria-label="關閉"
                          disabled={busy}
                        >
                          <X size={20} />
                        </Button>
                      </Radix.Close>
                    </header>
                    <div className="dialog-body">{children}</div>
                    {footer && <footer className="dialog-footer">{footer}</footer>}
                  </motion.div>
                </Radix.Content>
              </motion.div>
            </Radix.Overlay>
          )}
        </AnimatePresence>
      </Radix.Portal>
    </Radix.Root>
  );
}
