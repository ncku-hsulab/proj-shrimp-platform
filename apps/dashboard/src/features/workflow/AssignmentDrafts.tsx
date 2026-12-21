import type { Pond } from "@/api/types";
import { useWorkspaceState } from "@/app/state";
import { DraftMenu } from "@/components/DraftMenu";
import type { Draft } from "@/features/editor/draft";
import { slotFor } from "@/features/editor/draftRevision";
import { actions, editorKinds, type Assignment } from "@/lib/workflow";

export function assignmentRequest(pond: Pond, task: Assignment, feedDay?: string) {
  return { pond, kind: editorKinds[task], assignment: task, send: task === "send", feedDay };
}

type Props = {
  ponds: Pond[];
  task: Assignment;
  feedDay?: string;
  canResume: (pond: Pond) => boolean;
  begin: (pond: Pond) => void;
};

export function AssignmentDrafts({ ponds, task, feedDay, canResume, begin }: Props) {
  const [drafts, setDrafts] = useWorkspaceState<Record<string, Draft>>("editorDrafts", {});
  // Use the editor's exact slot. Search should never hide a draft, but another
  // site, feed day, correction or dispatch task must not open it.
  const items = ponds.flatMap((pond) => {
    const request = assignmentRequest(pond, task, feedDay);
    const slot = slotFor(request, request.kind);
    const draft = drafts[slot];
    if (!draft) return [];
    return [
      {
        id: draft.entry.id,
        title: pond.code + " · " + actions[task],
        when: draft.when,
        resume: canResume(pond) ? () => begin(pond) : undefined,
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
  return <DraftMenu items={items} label={"未完成的" + actions[task]} />;
}
