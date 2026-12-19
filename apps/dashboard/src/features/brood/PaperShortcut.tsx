import { useContext } from "react";
import { Link } from "@tanstack/react-router";
import { Printer } from "lucide-react";
import { Context } from "@/app/context";
import { useWorkspaceRef, useWorkspaceState } from "@/app/state";
import type { Plan, Settings, Target } from "@/features/paper/issue/plan";
import type { PaperForm } from "@/api/types";
import { today } from "@/lib/time";

type Draft = Omit<Settings, "site"> & { picks: Partial<Record<Settings["kind"], Target[]>> };
const key = "paper/issue/annan";

export function PaperShortcut() {
  const app = useContext(Context);
  const [, setMode] = useWorkspaceState<"issue" | "scan" | "archive">("paper-tab-annan", "issue");
  const [, setPreview] = useWorkspaceState<PaperForm[]>("paper-preview-annan", []);
  const [, setDraft] = useWorkspaceState<Draft>(key, () => ({
    kind: "water",
    date: today(),
    feedCode: "",
    meal: "",
    picks: {},
  }));
  const [batch] = useWorkspaceState<Plan | undefined>(key + "/batch", undefined);
  const locked = useWorkspaceRef(key + "/lock", false);
  if (!app) return null;
  return (
    <Link
      to="/paper"
      className="brood-paper"
      onClick={(e) => {
        if (
          e.defaultPrevented ||
          e.altKey ||
          e.metaKey ||
          e.ctrlKey ||
          e.shiftKey ||
          e.button !== 0
        )
          return;
        app.select("annan");
        setPreview([]);
        setMode("issue");
        // Never replace picked rows or a page batch being issued or retried.
        if (!batch && !locked.current) setDraft((prev) => ({ ...prev, kind: "weigh" }));
      }}
    >
      <Printer size={15} aria-hidden="true" />
      {batch ? "繼續紙單" : "秤重紙單"}
    </Link>
  );
}
