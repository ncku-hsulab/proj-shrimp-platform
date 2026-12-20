import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useApp } from "@/app/context";
import { supports, type Stage } from "@/lib/workflow";
import { Workflow } from "@/features/workflow/Workflow";
export const Route = createFileRoute("/stages/$stage")({ component: StageRoute });
function StageRoute() {
  const { site } = useApp();
  const { stage } = Route.useParams();
  return supports(site, stage as Stage) ? (
    <Workflow selected={stage as Stage} />
  ) : (
    <Navigate to="/work" replace />
  );
}
