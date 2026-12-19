import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Download, X } from "lucide-react";
import { Button } from "@ui";

type Props = {
  count: number;
  busy: boolean;
  download: () => void;
  clear: () => void;
};

export function SelectionBar({ count, busy, download, clear }: Props) {
  const reduce = useReducedMotion();
  return (
    <div className="log-selection-position" inert={count === 0}>
      <AnimatePresence>
        {count > 0 && (
          <motion.fieldset
            className="log-selection floating-tool"
            aria-label="所選作業"
            initial={{ opacity: 0, y: reduce ? 0 : 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduce ? 0 : 5 }}
            transition={{ duration: reduce ? 0 : 0.16, ease: "easeOut" }}
          >
            <output>
              已選 <b>{count}</b> 筆
            </output>
            <Button disabled={busy} onClick={download} variant="primary" size="sm">
              <Download size={15} />
              匯出所選
            </Button>
            <button
              type="button"
              className="log-clear"
              onClick={clear}
              title="清除選取"
              aria-label="清除選取"
            >
              <X size={17} />
            </button>
          </motion.fieldset>
        )}
      </AnimatePresence>
    </div>
  );
}
