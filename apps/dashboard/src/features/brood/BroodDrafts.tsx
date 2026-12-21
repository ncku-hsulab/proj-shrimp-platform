import { DraftMenu } from "@/components/DraftMenu";
import { useWorkspaceState } from "@/app/state";
import type { Draft } from "./draft";
import { labels } from "./records";

export function useBroodDrafts(scope: string) {
  const [drafts, setDrafts] = useWorkspaceState<Record<string, Draft>>(scope, {});
  function drop(key: string, id: string) {
    setDrafts((old) => {
      if (old[key]?.id !== id) return old;
      const copy = { ...old };
      delete copy[key];
      return copy;
    });
  }
  return { drafts, setDrafts, drop };
}

type Props = {
  drafts: Record<string, Draft>;
  resume: (key: string) => void;
  drop: (key: string, id: string) => void;
};
export function BroodDrafts({ drafts, resume, drop }: Props) {
  const items = Object.entries(drafts)
    .filter(([, d]) => d.dirty)
    .map(([key, d]) => ({
      id: d.id,
      title: [d.tag, d.pond, labels[d.action]].filter(Boolean).join(" · "),
      when: d.at,
      resume: () => resume(key),
      discard: () => drop(key, d.id),
    }));
  return <DraftMenu items={items} label="未完成的種蝦作業" />;
}
