import { PageTitle } from "@/app/HeaderActions";
import { useState, lazy, Suspense, type ReactNode } from "react";
import { paperKey, type PaperContext } from "./context";
import { titles } from "./common";
import { AnimatePresence, motion } from "motion/react";
import { Files, ScanLine, Printer } from "lucide-react";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { writable, sites } from "@/lib/farm";
import type { PaperForm } from "@/api/types";
import { Empty, Loading } from "@/components/States";
import { Issue } from "./issue/Issue";
import { Archive } from "./Archive";
import { useIntake } from "./useIntake";
import "./paper.css";

const ScanDesk = lazy(() => import("./ScanDesk"));
const PrintView = lazy(() => import("./PrintView").then((m) => ({ default: m.PrintView })));
const sections = [
  { id: "issue", label: "開立紙單", Icon: Printer },
  { id: "scan", label: "掃描回填", Icon: ScanLine },
  { id: "archive", label: "已開紙單", Icon: Files },
] as const;
type Mode = (typeof sections)[number]["id"];
type Props = {
  scope?: PaperContext;
  tab?: Mode;
  onTabChange?: (mode: Mode) => void;
  back?: ReactNode;
};
export function PaperWorkspace({ scope, tab, onTabChange, back }: Props) {
  const { user, site, queries, client } = useApp();
  const key = paperKey(site, scope);
  const [saved, choose] = useWorkspaceState<Mode>("paper-tab-" + key, "issue");
  const mode = scope ? (tab ?? "scan") : saved;
  // An explicit task link always opens the requested action. Keep intake and
  // pending issue batches in the workspace, but drop the transient preview.
  const commonPreview = useWorkspaceState<PaperForm[]>("paper-preview-" + key, []);
  const taskPreview = useState<PaperForm[]>([]);
  const [printing, print] = scope ? taskPreview : commonPreview;
  const inbox = useIntake(scope);
  const allowed = writable(user, site);
  function open(next: Mode) {
    print([]);
    if (scope) onTabChange?.(next);
    else choose(next);
  }
  function issued(forms: PaperForm[]) {
    for (const f of forms) client.setQueryData(queries.paper(f.id).queryKey, f);
    void client.invalidateQueries({ queryKey: queries.papers(site).queryKey });
    print(forms);
  }
  return (
    <section className="paper-workspace">
      {back}
      <div className="page-head paper-head">
        <PageTitle>{scope ? titles[scope.kind] + "紙單" : "紙單作業"}</PageTitle>
      </div>
      {!allowed ? (
        <Empty title={sites[site] + "無法開立或回填"} detail="請切換至有登記權限的場別。" />
      ) : (
        <>
          <nav className="paper-tabs" aria-label="紙單流程">
            {sections.map(({ id, label, Icon }) => (
              <button key={id} type="button" aria-pressed={mode === id} onClick={() => open(id)}>
                <Icon size={16} />
                {label}
                {id === "scan" && !!inbox.state.pages.length && (
                  <span className="inbox-count">{inbox.state.pages.length}</span>
                )}
                {mode === id && (
                  <motion.span
                    className="tab-line"
                    layoutId="paper-tab-line"
                    transition={{ type: "spring", stiffness: 445, damping: 38 }}
                  />
                )}
              </button>
            ))}
          </nav>
          <Suspense fallback={<Loading />}>
            <AnimatePresence initial={false} mode="wait">
              <motion.div
                key={site + (printing.length ? "print" : mode)}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.13 }}
              >
                {printing.length ? (
                  <PrintView pages={printing} back={() => print([])} scan={() => open("scan")} />
                ) : mode === "issue" ? (
                  <Issue scope={scope} onIssued={issued} />
                ) : mode === "scan" ? (
                  <ScanDesk intake={inbox} archive={() => open("archive")} />
                ) : (
                  <Archive
                    scope={scope}
                    print={print}
                    manual={(form) => {
                      inbox.manual(form);
                      open("scan");
                    }}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </Suspense>
        </>
      )}
    </section>
  );
}
