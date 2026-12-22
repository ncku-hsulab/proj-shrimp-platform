import type { ReactNode } from "react";
import { HeaderActions, PageTitle } from "@/app/HeaderActions";
import { useReceipts } from "./useReceipts";
import { CycleStartButton } from "@/components/CycleStartButton";
import { Link, useNavigate } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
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
import { taskProgress } from "@/lib/progress";
import { useAwaitingResults } from "./AwaitingResults";
import { Annotate } from "@/components/Annotate";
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

function useStep() {
  const { site } = useApp();
  return useWorkspaceState<Phase>("phase/" + site, "daily");
}

function Assignments({ stage }: { stage: Stage }) {
  const { site, board } = useApp();
  const write = useWorkspaceWriter();
  const { waiting, openReceipts } = useReceipts();
  const awaiting = useAwaitingResults(board.ponds.filter((p) => inStage(p, site, stage)));
  const [phase, switchPhase] = useStep();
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
            {progress.done === progress.total && <Check size={14} aria-hidden />}
            今日 {progress.done} / {progress.total} 池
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
          <div key={task} className="task-line">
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
  return (
    <div className="task-links">
      {actionsFor(stage, stage === "grow" ? phase : "daily").map((task) => (
        <TaskLine key={task} still={!!reduced}>
          {taskRow(task)}
        </TaskLine>
      ))}
    </div>
  );
}

// Rows two stages share keep their element and glide to a new place. A row the
// next stage lacks goes at once, so two labels never show in the same slot.
function TaskLine({ children, still }: { children: ReactNode; still: boolean }) {
  return (
    <motion.div
      layout={still ? false : "position"}
      className="task-line"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={
        still
          ? { duration: 0 }
          : {
              opacity: { duration: 0.16, delay: 0.06 },
              layout: { duration: 0.2, ease: [0.2, 0.8, 0.2, 1] },
            }
      }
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

function StageTasks({ stage, header }: { stage: Stage; header: boolean }) {
  const [phase, switchPhase] = useStep();
  const compact = useCompact();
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
          {stage === "grow" && !compact && (
            <Segments
              indicator="capsule"
              name="育成步驟"
              items={phases}
              value={phase}
              choose={switchPhase}
            />
          )}
          <StageNotes stage={stage} />
        </div>
      )}
      <Annotate at="workflow">
        <Assignments stage={stage} />
      </Annotate>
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
            active={active}
            pending={ponds.filter((p) => p.pendingInventory).length}
          />
        )}
        {!overview && (
          <section id="station-tasks" aria-label={stageLabel[stage] + "作業"}>
            <StageTasks key={site} header={!!header} stage={stage} />
          </section>
        )}
      </div>
    </div>
  );
}
