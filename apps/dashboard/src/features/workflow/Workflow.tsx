import { useState, type ReactNode, type Ref } from "react";
import { HeaderActions, PageTitle } from "@/app/HeaderActions";
import { useReceipts } from "./useReceipts";
import { CycleStartButton } from "@/components/CycleStartButton";
import { Link, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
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
import { Segments, StepPages } from "@ui";
import { useCompact } from "@/hooks/useCompact";
import { useApp } from "@/app/context";
import { Trail } from "@/app/routing/Trail";
import { useWorkspaceState, useWorkspaceWriter } from "@/app/state";
import {
  actionsFor,
  shared,
  stageScope,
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
import { useAwaitingResults } from "./AwaitingResults";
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
};

function Assignments({ stage, compare }: { stage: Stage; compare?: Stage }) {
  const { site, board } = useApp();
  const write = useWorkspaceWriter();
  const { waiting, openReceipts } = useReceipts();
  const awaiting = useAwaitingResults(board.ponds.filter((p) => inStage(p, site, stage)));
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
        {task === "lab" && awaiting.items.length > 0 && (
          <small id={"progress-" + stage + "-lab"}>
            {awaiting.items.length}
            {awaiting.more && "+"} 筆待回報
          </small>
        )}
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
        aria-label={label}
        aria-describedby={
          progress || (task === "lab" && awaiting.items.length > 0)
            ? "progress-" + stage + "-" + task
            : undefined
        }
      >
        {row}
      </Link>
    );
  }

  const compact = useCompact();
  const reduced = useReducedMotion();
  if (compact) {
    const rows = (step: Phase) => (
      <div className="task-links">
        {actionsFor(stage, step).map((task) => (
          <div key={task} className="task-line" data-own={!shared.includes(task) || undefined}>
            {taskRow(task)}
          </div>
        ))}
      </div>
    );
    return stage === "grow" ? (
      <StepPages items={phases} name="育成步驟" value={phase} choose={switchPhase}>
        {rows}
      </StepPages>
    ) : (
      rows("daily")
    );
  }
  const other = compare && compare !== stage ? actionsFor(compare) : undefined;
  return (
    <>
      <AnimatePresence initial={false} mode="popLayout">
        {stage === "grow" && (
          <motion.div
            key="phases"
            className="task-phases"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.16 }}
          >
            <Segments
              indicator="capsule"
              name="育成步驟"
              items={phases}
              value={phase}
              choose={switchPhase}
            />
          </motion.div>
        )}
      </AnimatePresence>
      <div className="task-links">
        <AnimatePresence initial={false} mode="popLayout">
          {actionsFor(stage, phase).map((task) => (
            <TaskLine
              key={task}
              own={!shared.includes(task)}
              leaving={!!other && !other.includes(task)}
              still={!!reduced}
            >
              {taskRow(task)}
            </TaskLine>
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}

// Rows two stages share keep their element and glide to a new place. An
// outgoing row is still painted, but leaves keyboard and screen readers at once.
function TaskLine({
  children,
  own,
  leaving,
  still,
  ref,
}: {
  children: ReactNode;
  own: boolean;
  leaving: boolean;
  still: boolean;
  ref?: Ref<HTMLDivElement>;
}) {
  const present = useIsPresent();
  return (
    <motion.div
      ref={ref}
      layout={still ? false : "position"}
      className="task-line"
      data-own={own || undefined}
      data-leaving={leaving || undefined}
      inert={!present}
      aria-hidden={!present || undefined}
      initial={{ opacity: 0, x: still ? 0 : 14 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: still ? 0 : -8 }}
      transition={{ duration: still ? 0 : 0.24, ease: [0.18, 0.72, 0.28, 1] }}
    >
      {children}
    </motion.div>
  );
}

function StageNotes({ stage }: { stage: Stage }) {
  const { site } = useApp();
  const write = useWorkspaceWriter();
  return (
    <Link
      to="/journal"
      className="stage-notes"
      aria-label={stageLabel[stage] + "月記"}
      title={stageLabel[stage] + "月記"}
      onClick={() => write("diaryPond/" + site, site === "annan" ? stageScope(stage) : "")}
    >
      <NotebookPen size={18} aria-hidden />
      <span>月記</span>
    </Link>
  );
}

function StageTasks({
  stage,
  header,
  compare,
}: {
  stage: Stage;
  header: boolean;
  compare?: Stage;
}) {
  return (
    <div className="task-set">
      {header ? (
        <>
          <PageTitle>
            <span data-flow-label="stage" data-journey={"/stages/" + stage}>
              {stageLabel[stage]}
            </span>
          </PageTitle>
          <HeaderActions>
            <StageNotes stage={stage} />
          </HeaderActions>
        </>
      ) : (
        <div className="task-title">
          <h2>
            <span data-flow-label="stage">{stageLabel[stage]}</span>
          </h2>
          <StageNotes stage={stage} />
        </div>
      )}
      <Assignments stage={stage} compare={compare} />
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
  const [hovered, hover] = useState<Stage>();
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
          <PageTitle>
            <span data-flow-label="work" data-journey="/work">
              作業流程
            </span>
          </PageTitle>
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
            hovered={overview ? undefined : hovered}
            onHover={hover}
            active={active}
            progress={(s) => stageProgress(board, site, s)}
            pending={ponds.filter((p) => p.pendingInventory).length}
            total={ponds.length}
          />
        )}
        {!overview && (
          <section id="station-tasks" aria-label={stageLabel[stage] + "作業"}>
            <StageTasks key={site} header={!!header} stage={stage} compare={hovered} />
          </section>
        )}
      </div>
    </div>
  );
}
