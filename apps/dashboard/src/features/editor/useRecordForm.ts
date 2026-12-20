import { useState, useRef } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { useMutation, useQuery } from "@tanstack/react-query";
import { shiftDay } from "@ui";
import { ApiError } from "@/api/client";
import { useApp, type EditRequest, type EditorKind } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { today } from "@/lib/time";
import { siteVersions } from "@/features/rounds/references";
import { applyReference, changeFeedDay, feedReference } from "./dailyFeed";
import { newDraft, type Draft } from "./draft";
import { draftRevision, slotFor } from "./draftRevision";
import { serialize } from "./serialize";

export type RecordFormProps = {
  request: EditRequest;
  kind: EditorKind;
  close: () => void;
  setBusy: (value: boolean) => void;
};

export function useRecordForm({ request, kind, close, setBusy }: RecordFormProps) {
  const { save, board, queries, api, client } = useApp();
  const [drafts, setDrafts] = useWorkspaceState<Record<string, Draft>>("editorDrafts", {});
  const slot = slotFor(request, kind);
  const [initial, setInitial] = useState(() => drafts[slot] ?? newDraft(request, kind));
  const [restored, setRestored] = useState(Boolean(drafts[slot]));
  const [savedLab, setSavedLab] = useState<string>();
  const [problem, setProblem] = useState("");
  const [conflict, setConflict] = useState(false);
  const banner = useRef<HTMLDivElement>(null);
  const mutation = useMutation({
    mutationFn: ({ entry, command }: ReturnType<typeof serialize>) => save(entry, command),
  });
  const forget = () =>
    setDrafts((all) => {
      const copy = { ...all };
      delete copy[slot];
      return copy;
    });
  const cache = (value: Draft) => setDrafts((all) => ({ ...all, [slot]: value }));
  const form = useForm({
    defaultValues: initial,
    onSubmit: async ({ value }) => {
      setProblem("");
      setBusy(true);
      setConflict(false);
      try {
        if (ref.existing) throw new Error("本日已有投料量，請核對原單。");
        let id = savedLab;
        if (!id) {
          const command = serialize(kind, applyReference(value, ref), request, board);
          id = (await mutation.mutateAsync(command)).id;
          forget();
        }
        if (kind === "lab" && value.report) {
          try {
            await api.attachReport(id, value.report);
            void client.invalidateQueries({ queryKey: ["reports", id] });
          } catch (error) {
            setSavedLab(id);
            setProblem(
              "送檢紀錄已儲存，PDF 未附加。" + (error instanceof Error ? error.message : ""),
            );
            return;
          }
        }
        close();
      } catch (e) {
        cache(value);
        setConflict(e instanceof ApiError && e.status === 409);
        setProblem(e instanceof Error ? e.message : "未完成送出，請核對資料");
        requestAnimationFrame(() => banner.current?.scrollIntoView({ block: "nearest" }));
      } finally {
        setBusy(false);
      }
    },
  });
  const draft = useStore(form.store, (s) => s.values);
  const busy = useStore(form.store, (s) => s.isSubmitting);
  const daily = kind === "feed" && request.pond.site === "hualien" && !request.event;
  const day = draft.when.slice(0, 10);
  const refs = useQuery({
    ...queries.roundReferences(
      request.pond.site,
      day,
      daily ? siteVersions(board, request.pond.site) : "",
    ),
    enabled: daily && day.length === 10 && day <= today() && day >= "1900-01-01",
  });
  const catalog = useQuery({ ...queries.materials(request.pond.site), enabled: daily });
  const ref = daily ? feedReference(draft, refs.data, catalog.data) : {};

  const revision = draftRevision(draft, kind, board);
  function change<K extends keyof Omit<Draft, "entry">>(key: K, value: Draft[K]) {
    // Work-day and suggested feed belong to the time being edited.
    const next = { ...draft, [key]: value };
    if (key === "when" && kind === "feed") {
      if (daily) next.lines = changeFeedDay(draft, next.when);
      if (!request.feedDay && request.pond.site === "annan" && draft.values.day) {
        const date = next.when.slice(0, 10);
        if (date !== day)
          next.values = {
            ...draft.values,
            day: draft.values.day === day ? "" : shiftDay(date, -1),
          };
      }
    }
    cache(next);
    if (next.report !== draft.report) form.setFieldValue("report", next.report);
    if (next.lines !== draft.lines) form.setFieldValue("lines", next.lines);
    if (next.values !== draft.values) form.setFieldValue("values", next.values);
    if (next.when !== draft.when) form.setFieldValue("when", next.when);
    if (next.stages !== draft.stages) form.setFieldValue("stages", next.stages);
    if (next.destinations !== draft.destinations)
      form.setFieldValue("destinations", next.destinations);
  }

  function replace(next: Draft) {
    setInitial(next);
    form.reset(next);
    setConflict(false);
    setProblem("");
  }
  function reset() {
    forget();
    setRestored(false);
    replace(newDraft({ ...request, pond: revision.current ?? request.pond }, kind));
  }
  function review() {
    const latest = revision.reviewed();
    if (!latest) return;
    replace(latest);
    cache(latest);
  }
  function submit() {
    if (!form.state.isSubmitting) void form.handleSubmit();
  }
  return {
    savedLab,
    draft: applyReference(draft, ref),
    change,
    submit,
    busy,
    restored,
    reset,
    ref,
    revision,
    review,
    banner,
    conflict,
    problem,
  };
}
