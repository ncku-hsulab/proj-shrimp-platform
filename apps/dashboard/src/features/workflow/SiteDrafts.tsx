import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { DraftMenu } from "@/components/DraftMenu";
import type { Draft } from "@/features/editor/draft";
import { requestFromSlot } from "@/features/editor/draftRevision";
import { actions, type Action } from "@/lib/workflow";

// Everything unfinished at this site, whichever task it was started from.
export function SiteDrafts() {
  const { board, site, edit } = useApp();
  const [drafts, setDrafts] = useWorkspaceState<Record<string, Draft>>("editorDrafts", {});
  const items = Object.entries(drafts).flatMap(([slot, draft]) => {
    const request = requestFromSlot(slot, board);
    if (!request || request.pond.site !== site) return [];
    const task = (request.assignment ?? request.kind) as Action;
    return [
      {
        id: draft.entry.id,
        title: request.pond.code + " · " + (actions[task] ?? "作業"),
        when: draft.when,
        resume: () => edit(request),
        discard: () =>
          setDrafts((old) => {
            if (old[slot] !== draft) return old;
            const next = { ...old };
            delete next[slot];
            return next;
          }),
      },
    ];
  });
  return <DraftMenu items={items} label="未完成的作業" />;
}
