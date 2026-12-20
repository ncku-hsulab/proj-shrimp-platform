import type { Board, PaperForm } from "@/api/types";
import { inStage, type Scope } from "@/lib/workflow";
import type { Kind } from "./schema";

export type PaperContext = { stage: Scope; kind: Kind };
export type PaperMode = "issue" | "scan" | "archive";

export function isFormKind(task: string): task is Kind {
  return task === "water" || task === "feed" || task === "weigh" || task === "checklist";
}
export function paperKey(site: string, context?: PaperContext) {
  return context ? [site, context.stage, context.kind].join("/") : site;
}
export function belongsToTask(
  form: Pick<PaperForm, "kind" | "site" | "rows">,
  board: Board,
  scope?: PaperContext,
) {
  if (!scope) return true;
  if (form.kind !== scope.kind) return false;
  return form.rows.every((r) =>
    board.ponds.some((p) => p.code === r.pond && inStage(p, form.site, scope.stage)),
  );
}
