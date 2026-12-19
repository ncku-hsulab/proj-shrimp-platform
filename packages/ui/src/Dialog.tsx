import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import * as Radix from "@radix-ui/react-dialog";
import { X } from "lucide-react";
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
  onExited,
}: DialogProps) {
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
                  onEscapeKeyDown={(e) => {
                    if (busy) e.preventDefault();
                  }}
                >
                  <motion.div
                    className={wide ? "dialog wide" : "dialog"}
                    initial={{ opacity: 0, y: 12, scale: 0.989 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.992 }}
                    transition={{ duration: 0.18, ease: [0.2, 0.8, 0.25, 1] }}
                  >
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
