import { useId, useState } from "react";
import { Link } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
import { ChevronRight, ClipboardCheck, NotebookPen, Plus, ScanLine } from "lucide-react";
import { Dialog, slideSelection } from "@ui";
import { useApp } from "./context";
import { sites } from "@/lib/farm";
import { RoundsDialog } from "@/features/rounds/RoundsDialog";
import { QuickActions } from "@/features/overview/QuickActions";

export function EntryTray() {
  const { selected, site, edit } = useApp();
  const [open, show] = useState(false);
  const [rounds, setRounds] = useState(false);
  const reduce = useReducedMotion();
  const id = useId();
  return (
    <>
      <motion.button
        type="button"
        className="quick-entry"
        aria-label={"登記 · 快速新增 " + selected.code + " 池位紀錄"}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => show(true)}
        whileTap={{ scale: 0.92 }}
        transition={slideSelection}
      >
        <motion.span layoutId={reduce ? undefined : id} className="entry-shape" />
        <motion.span animate={{ rotate: open ? 45 : 0 }} transition={slideSelection}>
          <Plus size={17} />
        </motion.span>
        <span>登記</span>
      </motion.button>
      <Dialog
        open={open}
        onOpenChange={show}
        title={selected.code + " · 登記作業"}
        description={sites[site] + " · " + selected.zone}
        surfaceId={reduce ? undefined : id}
      >
        <div className="tray">
          <QuickActions onChoose={() => show(false)} />
          <button
            type="button"
            onClick={() => {
              show(false);
              edit({ pond: selected });
            }}
          >
            <NotebookPen size={19} />
            {selected.cycleId ? "其他作業" : "池位管理"}
            <ChevronRight size={16} />
          </button>
          <button
            type="button"
            onClick={() => {
              show(false);
              setRounds(true);
            }}
          >
            <ClipboardCheck size={19} />
            批次巡池
            <ChevronRight size={16} />
          </button>
          <Link to="/paper" onClick={() => show(false)}>
            <ScanLine size={19} />
            列印與掃描紙單
            <ChevronRight size={16} />
          </Link>
        </div>
      </Dialog>
      {rounds && <RoundsDialog close={() => setRounds(false)} />}
    </>
  );
}
