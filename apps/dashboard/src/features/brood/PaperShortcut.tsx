import { useContext } from "react";
import { Link } from "@tanstack/react-router";
import { Printer } from "lucide-react";
import { Context } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { paperKey } from "@/features/paper/context";
import type { Plan } from "@/features/paper/issue/plan";

const roster = { stage: "field", kind: "weigh" } as const;
export function PaperShortcut() {
  const app = useContext(Context);
  const [batch] = useWorkspaceState<Plan | undefined>(
    "paper/issue/" + paperKey("annan", roster) + "/batch",
    undefined,
  );
  if (!app || app.site !== "annan") return null;
  return (
    <Link
      to="/tasks/$stage/$task"
      params={{ stage: roster.stage, task: roster.kind }}
      search={{ paper: "issue" }}
      className="brood-paper"
    >
      <Printer size={15} aria-hidden="true" />
      {batch ? "繼續紙單" : "秤重紙單"}
    </Link>
  );
}
