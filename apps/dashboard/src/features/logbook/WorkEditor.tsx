import { useId, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button, Dialog } from "@ui";
import type { WorkStart } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { sites } from "@/lib/farm";
import { categories, makeStart, startDraft, type StartDraft } from "./records";
import { WorkFields } from "./WorkFields";
import "./work-controls.css";

export function WorkEditor({
  initialKind,
  date,
  close,
  saved,
}: {
  initialKind: WorkStart["kind"];
  date?: string;
  close: () => void;
  saved: (task: WorkStart) => void;
}) {
  const { site, api, client, notice } = useApp();
  const form = useId();
  const [open, setOpen] = useState(true);
  const [stored, remember] = useWorkspaceState<StartDraft | undefined>(
    "newWork-" + site,
    undefined,
  );
  const [initial, setInitial] = useState(() => startDraft(site, initialKind, date));
  const [resumed, resume] = useState(!!stored);
  const draft = stored ?? initial;
  const [error, setError] = useState("");
  const change = (v: Partial<StartDraft>) => remember({ ...draft, ...v });
  const create = useMutation({
    mutationFn: api.startWork,
    onSuccess: async (receipt, task) => {
      await client.invalidateQueries({ queryKey: ["logbook", site] });
      saved(task);
      notice(receipt.duplicate ? "此單已經登記" : "已新增場務紀錄");
      remember(undefined);
      setOpen(false);
    },
  });
  const task = draft.kind;
  return (
    <Dialog
      textSizeControl
      drawer
      title={resumed ? "接續場務草稿" : "新增場務紀錄"}
      description={sites[site] + " · " + categories[task]}
      open={open}
      onOpenChange={setOpen}
      onExited={close}
      busy={create.isPending}
      footer={
        <>
          <Button disabled={create.isPending} onClick={() => setOpen(false)}>
            {stored ? "保留草稿" : "取消"}
          </Button>
          <Button variant="primary" type="submit" form={form} loading={create.isPending}>
            登記場務
          </Button>
        </>
      }
    >
      <form
        id={form}
        className="stack work-editor"
        onSubmit={(e) => {
          e.preventDefault();
          if (create.isPending) return;
          setError("");
          try {
            create.mutate(makeStart(draft));
          } catch (e) {
            setError(e instanceof Error ? e.message : "請核對內容");
          }
        }}
      >
        <fieldset className="form-grid" disabled={create.isPending}>
          {resumed && (
            <div className="span hint split">
              已接續此場的草稿
              <button
                className="inline-link"
                type="button"
                onClick={() => {
                  setInitial(startDraft(site, initialKind, date));
                  remember(undefined);
                  resume(false);
                  setError("");
                  create.reset();
                }}
              >
                清空重填
              </button>
            </div>
          )}
          <WorkFields draft={draft} change={change} />
        </fieldset>
        {(error || create.error) && (
          <p className="alert" role="alert">
            {error || create.error?.message}
          </p>
        )}
      </form>
    </Dialog>
  );
}
