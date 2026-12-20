import "@/styles/app-actions.css";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import { ChevronRight, ClipboardCheck, NotebookPen, Plus, Workflow } from "lucide-react";
import { Dialog, slideSelection } from "@ui";
import { useApp } from "./context";
import { sites } from "@/lib/farm";
import { RoundsDialog } from "@/features/rounds/RoundsDialog";
import { QuickActions } from "@/features/overview/QuickActions";

export function EntryTray({ dock = false }: { dock?: boolean } = {}) {
  const { selected, site, edit } = useApp();
  const [open, show] = useState(false);
  const [rounds, setRounds] = useState(false);
  return (
    <>
      <motion.button
        type="button"
        className={dock ? "dock-action" : "quick-entry"}
        data-hint={dock ? "登記 " + selected.code + " 作業" : undefined}
        aria-label={"登記 · 快速新增 " + selected.code + " 池位紀錄"}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => show(true)}
        whileTap={{ scale: 0.954 }}
        transition={slideSelection}
      >
        <motion.span animate={{ rotate: open ? 45 : 0 }} transition={slideSelection}>
          <Plus size={dock ? 21 : 17} />
        </motion.span>
        {!dock && <span>登記</span>}
      </motion.button>
      <Dialog
        open={open}
        onOpenChange={show}
        title={selected.code + " · 登記作業"}
        description={sites[site] + " · " + selected.zone}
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
          <Link to="/work" onClick={() => show(false)}>
            <Workflow size={19} />
            作業流程
            <ChevronRight size={16} />
          </Link>
        </div>
      </Dialog>
      {rounds && <RoundsDialog close={() => setRounds(false)} />}
    </>
  );
}
