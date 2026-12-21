import { useReceipts } from "./useReceipts";
import { CycleStartButton } from "@/components/CycleStartButton";
import { Link, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import {
  ArrowUpRight,
  Boxes,
  Check,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Droplets,
  Egg,
  FlaskConical,
  LifeBuoy,
  Microscope,
  NotebookPen,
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
  type LucideIcon,
} from "lucide-react";
import { StepPages } from "@ui";
import { useCompact } from "@/hooks/useCompact";
import { useApp } from "@/app/context";
import { Trail } from "@/app/routing/Trail";
import { useWorkspaceState, useWorkspaceWriter } from "@/app/state";
import {
  actionsFor,
  actionLabel,
  stageLabel,
  inStage,
  type Action,
  type Phase,
  type Stage,
  phases,
} from "@/lib/workflow";
import { writable } from "@/lib/farm";
import { stageProgress, taskProgress } from "@/lib/progress";
import { SiteDrafts } from "./SiteDrafts";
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

function Assignments({ stage }: { stage: Stage }) {
  const { site, board } = useApp();
  const write = useWorkspaceWriter();
  const { waiting, openReceipts } = useReceipts();
  const [phase, switchPhase] = useWorkspaceState<Phase>("phase/" + site, "daily");
  function taskRow(task: Action) {
    const Icon = icons[task];
    const label = actionLabel(stage, task);
    const progress = taskProgress(board, site, stage, task);
    const row = (
      <>
        <Icon size={20} />
        <span data-journey={"/tasks/" + stage + "/" + task}>{label}</span>
        {task === "receive" && !!waiting && <small>{waiting} 筆待簽收</small>}
        {progress && (
          <small
            id={"progress-" + stage + "-" + task}
            className="task-progress"
            data-complete={progress.done === progress.total}
          >
            <span className="sr-only">今日已登記 </span>
            {progress.done === progress.total && <Check size={14} aria-hidden />}
            {progress.done} / {progress.total}
          </small>
        )}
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
          to="/tasks/$stage/$task"
          params={{ stage, task }}
          onClick={() => {
            write("brood:selection", { filter: task === "spawn" ? "pending" : "active", term: "" });
            write("focusTag", "");
          }}
        >
          {row}
        </Link>
      );
    return (
      <Link
        key={task}
        to="/tasks/$stage/$task"
        params={{ stage, task }}
        aria-label={progress && label}
        aria-describedby={progress && "progress-" + stage + "-" + task}
      >
        {row}
      </Link>
    );
  }

  function rows(step: Phase) {
    return <div className="task-links">{actionsFor(stage, step).map(taskRow)}</div>;
  }
  return stage === "grow" ? (
    <StepPages items={phases} name="育成步驟" value={phase} choose={switchPhase}>
      {rows}
    </StepPages>
  ) : (
    rows("daily")
  );
}

// An outgoing step is still painted during its exit but must immediately
// leave keyboard navigation and the accessibility tree.
function StageTasks({ stage, header }: { stage: Stage; header: boolean }) {
  const active = useIsPresent();
  return (
    <div inert={!active} aria-hidden={!active}>
      {header ? (
        <h1>
          <span data-flow-label="stage" data-journey={"/stages/" + stage}>
            {stageLabel[stage]}
          </span>
        </h1>
      ) : (
        <h2>
          <span data-flow-label="stage">{stageLabel[stage]}</span>
        </h2>
      )}
      <Assignments stage={stage} />
    </div>
  );
}

export function Workflow({ selected }: { selected?: Stage }) {
  const { board, site, user } = useApp();
  const compact = useCompact();
  const navigate = useNavigate();
  const [saved, set] = useWorkspaceState<Stage>("stage/" + site, "grow");
  const stage = selected ?? saved;
  const pending = board.ponds.filter((p) => p.site === site && p.pendingInventory).length;
  const overview = compact && !selected;
  const ponds = board.ponds.filter((p) => inStage(p, site, overview ? "field" : stage));
  const active = ponds.filter((p) => p.status === "active").length;
  const choose = (next: Stage) => {
    if (!overview && stage === next) return;
    set(next);
    if (compact || selected)
      void navigate({
        to: "/stages/$stage",
        params: { stage: next },
        replace: !!selected,
        ...(selected ? { viewTransition: false, resetScroll: false } : {}),
      });
  };
  const header = compact && selected;
  return (
    <div className="workflow" data-detail={header || undefined}>
      {header ? (
        <Trail>
          <Link to="/work">
            <span data-flow-label="work">作業流程</span>
          </Link>
        </Trail>
      ) : (
        <header className="workflow-header">
          <h1>
            <span data-flow-label="work" data-journey="/work">
              作業流程
            </span>
          </h1>
          {writable(user, site) ? (
            <div className="cycle-actions">
              <SiteDrafts />
              {pending > 0 && <CycleStartButton inventory={"待盤點 " + pending + " 池"} />}
              <CycleStartButton />
              <Link to="/tasks/$stage/$task" params={{ stage: "field", task: "water" }}>
                <Droplets size={17} />
                <span data-journey="/tasks/field/water">全場巡水</span>
              </Link>
            </div>
          ) : (
            <span>唯讀</span>
          )}
        </header>
      )}
      <div className="work-area">
        {!header && (
          <Cycle
            site={site}
            value={overview ? undefined : stage}
            choose={choose}
            active={active}
            progress={(s) => stageProgress(board, site, s)}
            pending={ponds.filter((p) => p.pendingInventory).length}
            total={ponds.length}
          />
        )}
        {!overview && (
          <section id="station-tasks" aria-label={stageLabel[stage] + "作業"}>
            <AnimatePresence initial={false} mode="popLayout">
              <motion.div
                key={site + stage}
                className="task-set"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -8 }}
                transition={{ duration: 0.23, ease: [0.18, 0.72, 0.28, 1] }}
              >
                <StageTasks header={!!header} stage={stage} />
              </motion.div>
            </AnimatePresence>
          </section>
        )}
      </div>
    </div>
  );
}
