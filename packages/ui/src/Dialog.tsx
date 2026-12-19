import { type ReactNode } from "react";
import { AnimatePresence, motion, useDragControls, useReducedMotion } from "motion/react";
import * as Radix from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { ScrollFade } from "@animate-ui/react/primitives/effects/scroll-fade";
import { useDialogFocus } from "./useDialogFocus";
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
  headerAction?: ReactNode;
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
  headerAction,
  onExited,
}: DialogProps) {
  const sheet = useDragControls();
  const reduced = useReducedMotion();
  // Read the form factor on presentation. Resizing an open sheet only needs CSS.
  const handheld =
    open &&
    typeof window !== "undefined" &&
    window.matchMedia("(max-width:539px), (max-width:600px) and (min-height:541px)").matches;
  const shift = reduced ? 0 : handheld ? "100%" : 10;
  const shrink = handheld || reduced ? 1 : 0.989;
  const focus = useDialogFocus();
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
                {...focus.capture}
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
                    focus.remember();
                    if (handheld && event.currentTarget instanceof HTMLElement) {
                      // Avoid summoning the software keyboard before the sheet settles.
                      event.preventDefault();
                      event.currentTarget.focus({ preventScroll: true });
                    }
                  }}
                  onCloseAutoFocus={focus.restore}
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
                      transition: {
                        duration: reduced ? 0.08 : handheld ? 0.23 : 0.16,
                        ease: [0.32, 0, 0.68, 1],
                      },
                    }}
                    transition={{
                      duration: reduced ? 0.08 : handheld ? 0.39 : 0.21,
                      ease: [0.22, 0.93, 0.28, 1],
                      opacity: { duration: 0.12 },
                    }}
                  >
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
                      {headerAction}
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
                    <ScrollFade size={14} blur={0} shrink={0} className="dialog-body">
                      {children}
                    </ScrollFade>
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
