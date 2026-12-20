import { lazy, Suspense } from "react";
import { createFileRoute, Navigate, Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { Loading } from "@/components/States";
import { useApp } from "@/app/context";
import { Task } from "@/features/workflow/Task";
import { validAction, actions, type Scope, type Action } from "@/lib/workflow";
import { isFormKind, type PaperMode } from "@/features/paper/context";

export const Route = createFileRoute("/tasks/$stage/$task")({
  validateSearch: (s: Record<string, unknown>): { paper?: PaperMode } =>
    s.paper === "issue" || s.paper === "scan" || s.paper === "archive" ? { paper: s.paper } : {},
  component: TaskRoute,
});
const Forms = lazy(() =>
  import("@/features/paper/PaperWorkspace").then((m) => ({ default: m.PaperWorkspace })),
);
function TaskRoute() {
  const { site } = useApp();
  const { stage, task } = Route.useParams();
  const { paper } = Route.useSearch();
  const navigate = Route.useNavigate();
  if (!validAction(site, stage, task)) return <Navigate to="/" replace />;
  const key = [site, stage, task].join("/");
  if (paper && isFormKind(task)) {
    return (
      <Suspense fallback={<Loading />}>
        <Forms
          key={key}
          scope={{ kind: task, stage: stage as Scope }}
          tab={paper}
          onTabChange={(next) =>
            void navigate({ search: { paper: next }, replace: true, resetScroll: true })
          }
          back={
            <Link className="task-back" to="/tasks/$stage/$task" params={{ stage, task }} replace>
              <ChevronLeft size={17} />
              {actions[task]}
            </Link>
          }
        />
      </Suspense>
    );
  }
  return <Task key={key} stage={stage as Scope} task={task as Action} />;
}
