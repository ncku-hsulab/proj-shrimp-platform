import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeftRight,
  ArrowUpRight,
  BookOpen,
  Boxes,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Dna,
  Droplets,
  Egg,
  FlaskConical,
  LifeBuoy,
  Microscope,
  NotebookPen,
  NotebookTabs,
  PackageCheck,
  PackageOpen,
  Pipette,
  Scale,
  Shrimp,
  SlidersHorizontal,
  Split,
  Tag,
  Utensils,
  Waves,
  Wheat,
  type LucideIcon,
} from "lucide-react";
import { AutoHeight, Segments } from "@ui";
import { useApp } from "@/app/context";
import { Modes } from "@/app/Navigation";
import { useWorkspaceState, useWorkspaceWriter } from "@/app/state";
import {
  actions,
  actionsFor,
  inStage,
  phases,
  stageLabel,
  type Action,
  type Phase,
  type Stage,
} from "@/lib/workflow";
import { sites, writable } from "@/lib/farm";
import { useCompact } from "@/hooks/useCompact";
import { Cycle } from "./Cycle";
import "./workflow.css";

const icons: Record<Action, LucideIcon> = {
  water: Droplets,
  feed: Utensils,
  additive: Pipette,
  sample: Scale,
  check: Microscope,
  journal: ClipboardCheck,
  lab: FlaskConical,
  stock: Shrimp,
  restock: Boxes,
  move: Split,
  retain: LifeBuoy,
  send: ArrowUpRight,
  harvest: PackageOpen,
  close: Waves,
  lifecycle: SlidersHorizontal,
  receive: PackageCheck,
  brood: Shrimp,
  spawn: Egg,
  tag: Tag,
  weigh: Scale,
  checklist: ClipboardList,
  notes: NotebookPen,
};
const tools = [
  { to: "/records", label: "作業紀錄", Icon: BookOpen },
  { to: "/journal", label: "月記", Icon: NotebookPen },
  { to: "/logbook", label: "場務交班", Icon: NotebookTabs },
  { to: "/transfers", label: "跨場交接", Icon: ArrowLeftRight },
] as const;

export function Workflow() {
  const { site, board, user } = useApp();
  const [stage, choose] = useWorkspaceState<Stage>("stage/" + site, "grow");
  const [phase, switchPhase] = useWorkspaceState<Phase>("phase/" + site, "daily");
  const write = useWorkspaceWriter();
  const compact = useCompact();
  const ponds = board.ponds.filter((p) => inStage(p, site, stage));
  const active = ponds.filter((p) => p.status === "active").length;
  const waiting = board.shipments.filter(
    (s) => s.target === site && s.received === undefined,
  ).length;
  const canWrite = writable(user, site);
  const group = stage === "grow" ? phase : stage;
  function openReceipts() {
    write("exchangeStage/" + site, "waiting");
    write("exchangeQuery/" + site, "");
    write("exchangeFocus/" + site, "");
    write("exchangeDirection/" + site, site === "annan" ? "hualien" : "annan");
  }
  function taskRow(task: Action) {
    const Icon = icons[task];
    const label =
      task === "feed" && stage === "nursery"
        ? "育苗餵食"
        : task === "sample" && stage === "finish"
          ? "抽樣秤重"
          : actions[task];
    const row = (
      <>
        <Icon size={20} />
        <span>{label}</span>
        {task === "receive" && !!waiting && <small>{waiting} 筆待簽收</small>}
        <ChevronRight size={17} />
      </>
    );
    if (task === "receive")
      return (
        <Link key={task} to="/transfers" onClick={openReceipts}>
          {row}
        </Link>
      );
    if (task === "notes")
      return (
        <Link key={task} to="/journal">
          {row}
        </Link>
      );
    if (task === "spawn" || task === "brood")
      return (
        <Link
          key={task}
          to="/breeding"
          onClick={() => {
            write("brood:selection", { filter: task === "spawn" ? "pending" : "active", term: "" });
            write("focusTag", "");
          }}
        >
          {row}
        </Link>
      );
    return (
      <Link key={task} to="/tasks/$stage/$task" params={{ stage, task }}>
        {row}
      </Link>
    );
  }
  return (
    <div className="workflow">
      <header className="workflow-header">
        <h1>作業流程</h1>
        {!compact && <Modes analysis={false} />}
        {!canWrite ? (
          <span>唯讀</span>
        ) : waiting > 0 ? (
          <Link to="/transfers" onClick={openReceipts}>
            <PackageCheck size={17} />
            {waiting} 筆待簽收
          </Link>
        ) : (
          <span>{board.ponds.filter((p) => p.site === site).length} 個池位</span>
        )}
      </header>
      <div className="work-area">
        <div className="cycle-space">
          {!compact && <h2>{sites[site]}</h2>}
          <Cycle site={site} value={stage} choose={choose} />
        </div>
        <section id="station-tasks" aria-label={stageLabel[stage] + "作業"}>
          <div className="tasks-head">
            <h2>{stageLabel[stage]}</h2>
            <span>{active} 池養殖中</span>
          </div>
          <AutoHeight>
            {stage === "grow" && (
              <Segments name="育成步驟" value={phase} choose={switchPhase} items={phases} />
            )}
          </AutoHeight>
          <AutoHeight>
            <AnimatePresence initial={false} mode="popLayout">
              <motion.div
                key={site + group}
                className="task-links"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
              >
                {actionsFor(stage, phase).map(taskRow)}
              </motion.div>
            </AnimatePresence>
          </AutoHeight>
        </section>
      </div>
      <div className="work-tools">
        <section>
          <h2>全場作業</h2>
          <div className="work-shortcuts">
            {tools.map(({ to, label, Icon }) => (
              <Link key={to} to={to}>
                <Icon size={18} />
                {label}
              </Link>
            ))}
            <Link to="/tasks/$stage/$task" params={{ stage: "field", task: "water" }}>
              <Droplets size={18} />
              全場巡水
            </Link>
          </div>
        </section>
        <section>
          <h2>基本資料</h2>
          <div className="work-shortcuts">
            <Link to="/materials">
              <Wheat size={18} />
              餌料與添加劑
            </Link>
            <Link to="/tasks/$stage/$task" params={{ stage: "field", task: "lifecycle" }}>
              <SlidersHorizontal size={18} />
              池位管理
            </Link>
            <Link to="/batches">
              <Dna size={18} />
              家系與批次
            </Link>
            {site === "annan" && (
              <Link to="/breeding">
                <Tag size={18} />
                眼標名冊
              </Link>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
