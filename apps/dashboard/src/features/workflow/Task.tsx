import { Trail } from "@/app/routing/Trail";
import { AwaitingResults } from "./AwaitingResults";
import { PondAssignments } from "./PondAssignments";
import { lazy, Suspense } from "react";
import { Link, Navigate } from "@tanstack/react-router";
import { CalendarDays, LayoutGrid, Printer, ScanLine } from "lucide-react";
import { Button, Segments } from "@ui";
import { HeaderActions } from "@/app/HeaderActions";
import { useCompact } from "@/hooks/useCompact";
import { AnimatePresence, motion } from "motion/react";
import { useApp } from "@/app/context";
import { useWorkspaceState, useWorkspaceWriter } from "@/app/state";
import { Loading } from "@/components/States";
import { isFormKind } from "@/features/paper/context";
import {
  actionLabel,
  editorKinds,
  inStage,
  phaseFor,
  stageLabel,
  type Action,
  type Assignment,
  type Scope,
} from "@/lib/workflow";
import { writable } from "@/lib/farm";
import type { Pond } from "@/api/types";
import "./task.css";

const BroodPage = lazy(() => import("../brood/BroodPage").then((m) => ({ default: m.BroodPage })));
const Individuals = lazy(() => import("./Individuals"));

const FeedingMonth = lazy(() => import("./FeedingMonth"));
function FeedEntry({ ponds, stage }: { ponds: Pond[]; stage: Scope }) {
  const { site, user } = useApp();
  const [mode, choose] = useWorkspaceState<"daily" | "month">(
    "feedEntry/" + site + "/" + stage,
    "daily",
  );
  const compact = useCompact();
  const entryLabel = site === "hualien" ? "逐池日量" : "逐池登記";
  if (user.archive && !ponds.some((p) => p.cycleId))
    return <PondAssignments task="feed" stage={stage} ponds={ponds} />;
  return (
    <>
      {compact ? (
        <HeaderActions>
          <Button
            variant="ghost"
            className="condense"
            aria-label={mode === "daily" ? "單池月曆" : entryLabel}
            title={mode === "daily" ? "單池月曆" : entryLabel}
            onClick={() => choose(mode === "daily" ? "month" : "daily")}
          >
            {mode === "daily" ? <CalendarDays size={20} /> : <LayoutGrid size={20} />}
          </Button>
        </HeaderActions>
      ) : (
        <div className="feed-switch">
          <Segments
            indicator="capsule"
            name="投料登記方式"
            value={mode}
            choose={choose}
            items={[
              { value: "daily", label: entryLabel },
              { value: "month", label: "單池月曆" },
            ]}
          />
        </div>
      )}
      <div className="feed-pages">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.div
            key={mode}
            initial={{ opacity: 0, x: mode === "daily" ? -14 : 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24 }}
          >
            {mode === "daily" ? (
              <PondAssignments task="feed" stage={stage} ponds={ponds} />
            ) : (
              <Suspense fallback={<Loading />}>
                <FeedingMonth stage={stage} ponds={ponds} />
              </Suspense>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </>
  );
}
export function Task({ stage, task }: { stage: Scope; task: Action }) {
  const { board, site, user } = useApp();
  const write = useWorkspaceWriter();
  const canWrite = writable(user, site);
  const ponds = board.ponds.filter((p) => inStage(p, site, stage));
  const assignment = Object.hasOwn(editorKinds, task);
  const brood = task === "brood" || task === "spawn";
  if (!assignment && !brood && task !== "weigh" && task !== "tag")
    return <Navigate to="/work" replace />;
  return (
    <section className="task-page">
      <Trail
        current={
          <span data-journey={"/tasks/" + stage + "/" + task}>
            {stage === "nursery" && task === "feed" ? (
              <>
                <span className="sr-only">育苗</span>餵食
              </>
            ) : (
              actionLabel(stage, task)
            )}
          </span>
        }
        actions={
          canWrite &&
          isFormKind(task) && (
            <nav className="route-tools" aria-label="紙本輸入">
              <Link
                to="/tasks/$stage/$task"
                params={{ stage, task }}
                search={{ paper: "issue" }}
                aria-label={"列印" + actionLabel(stage, task) + "紙單"}
                title="列印紙單"
              >
                <Printer size={19} />
              </Link>
              <Link
                to="/tasks/$stage/$task"
                params={{ stage, task }}
                search={{ paper: "scan" }}
                aria-label={"掃描" + actionLabel(stage, task) + "紙單"}
              >
                <ScanLine size={19} />
                <span>掃描</span>
              </Link>
            </nav>
          )
        }
      >
        <Link
          to="/work"
          onClick={() => {
            if (stage !== "field") write("stage/" + site, stage);
          }}
        >
          <span data-flow-label="work">作業流程</span>
        </Link>
        {stage !== "field" && (
          <Link
            to="/stages/$stage"
            params={{ stage }}
            onClick={() => {
              write("stage/" + site, stage);
              if (stage === "grow") write("phase/" + site, phaseFor(task));
            }}
          >
            <span data-flow-label="stage">{stageLabel[stage]}</span>
          </Link>
        )}
      </Trail>
      {brood ? (
        <Suspense fallback={<Loading />}>
          <BroodPage embedded spawning={task === "spawn"} />
        </Suspense>
      ) : task === "feed" ? (
        <FeedEntry stage={stage} ponds={ponds} />
      ) : task === "weigh" || task === "tag" ? (
        <Suspense fallback={<Loading />}>
          <Individuals task={task} ponds={ponds} />
        </Suspense>
      ) : (
        <>
          {task === "lab" && <AwaitingResults key={site} ponds={ponds} />}
          <PondAssignments task={task as Assignment} stage={stage} ponds={ponds} />
        </>
      )}
    </section>
  );
}
