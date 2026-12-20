import { belongsToTask, paperKey, type PaperContext } from "./context";
import { useApp } from "@/app/context";
import { useWorkspaceRef, useWorkspaceState } from "@/app/state";
import type { Board, PaperForm, PaperSubmit } from "@/api/types";
import { sites } from "@/lib/farm";
import { ApiError } from "@/api/client";
import { describe, serial } from "./common";
import { newDraft, type Page, type Draft } from "./review/reading";
import type { PageScan } from "./schema";
import type { Reading } from "./files/import";

type Progress = Reading & { files: number; started: number; checking?: boolean };

type Batch = {
  pages: Page[];
  active: string;
  failures: string[];
  progress?: Progress;
  saving: string;
  problem?: string;
};
const empty: Batch = { pages: [], active: "", failures: [], saving: "" };
function append(
  prev: Batch,
  form: PaperForm,
  board: Board,
  source: string,
  scan?: PageScan,
): Batch {
  const page = prev.pages.find((item) => item.form.id === form.id);
  if (page)
    return {
      ...prev,
      failures: [
        ...prev.failures,
        serial(form.id) + " 已在核對清單中，保留先前內容。若要重掃，請先移除此頁。",
      ],
    };
  if (prev.pages.length >= 20) throw new Error("核對清單已有 20 張，請先移除已處理的頁面。");
  const draft = newDraft(form, board.ponds, scan);
  return {
    ...prev,
    active: prev.active || form.id,
    pages: [...prev.pages, { key: form.id, form, source, draft, scan }],
  };
}

export function useIntake(scope?: PaperContext) {
  const { site, board, api, queries, client, notice } = useApp();
  const key = "paperQueue-" + paperKey(site, scope);
  const [state, update] = useWorkspaceState<Batch>(key, empty);
  const controllerRef = useWorkspaceRef<AbortController | null>(key + "-job", null);
  const lockRef = useWorkspaceRef(key + "-posting", false);
  const latest = () => client.getQueryData<Board>(["board"]) ?? board;
  const active = state.pages.find((p) => p.key === state.active);
  function failure(label: string) {
    update((prev) => ({ ...prev, failures: [...prev.failures, label] }));
  }
  function manual(form: PaperForm) {
    if (form.site !== site || !belongsToTask(form, latest(), scope)) {
      failure("請回到原作業核對這張紙單。");
      return;
    }
    try {
      update((prev) => ({
        ...append(prev, form, latest(), "手動回填"),
        active: form.id,
        problem: undefined,
      }));
    } catch (error) {
      failure(describe(error));
    }
  }
  function edit(next: Draft) {
    if (lockRef.current) return;
    update((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.key === state.active ? { ...p, posted: undefined, draft: next } : p,
      ),
    }));
  }
  async function read(files: File[]) {
    if (controllerRef.current || !files.length) return;
    if (state.pages.length >= 20) {
      failure("請先移除已處理的頁面，最多保留 20 張。");
      return;
    }
    controllerRef.current = new AbortController();
    const login = api.signal();
    const signal = AbortSignal.any([login, controllerRef.current.signal]);
    const batch = { files: files.length, started: performance.now() };
    update((prev) => ({
      ...prev,
      progress: { ...batch, file: 1, name: files[0].name },
      failures: [],
    }));
    const onRead = (current: Reading) => {
      if (!signal.aborted) update((prev) => ({ ...prev, progress: { ...batch, ...current } }));
    };
    try {
      const { importPages } = await import("./files/import");
      for await (const item of importPages(files, signal, onRead)) {
        const source = item.name + (item.of > 1 ? " · " + item.page + " / " + item.of : "");
        if ("error" in item) {
          failure(source + "　" + item.error);
          continue;
        }
        try {
          const { scan } = item;
          update((prev) =>
            prev.progress ? { ...prev, progress: { ...prev.progress, checking: true } } : prev,
          );
          const form = await api.paper(scan.id, signal);
          signal.throwIfAborted();
          if (form.site !== site)
            throw new Error("這是" + sites[form.site] + "的紙單，請切換場別再掃描。");
          if (!belongsToTask(form, latest(), scope))
            throw new Error("表單類型或池區不符，請回到原作業掃描。");
          client.setQueryData(queries.paper(form.id).queryKey, form);
          update((prev) => append(prev, form, latest(), source, scan));
        } catch (error) {
          signal.throwIfAborted();
          failure(source + "　" + describe(error));
        }
      }
    } catch (error) {
      if (!signal.aborted) failure(describe(error));
    } finally {
      if (!login.aborted) update((prev) => ({ ...prev, progress: undefined }));
      controllerRef.current = null;
    }
  }
  function remove() {
    if (lockRef.current) return;
    update((prev) => {
      const index = prev.pages.findIndex((p) => p.key === state.active);
      const pages = prev.pages.filter((p) => p.key !== state.active);
      return {
        ...prev,
        pages,
        active: pages[Math.min(index, pages.length - 1)]?.key ?? "",
        problem: undefined,
      };
    });
  }
  async function reload() {
    if (!active || lockRef.current) return;
    const { form } = active;
    const login = api.signal();
    lockRef.current = true;
    update((prev) => ({ ...prev, saving: "reload", problem: undefined }));
    try {
      const [fresh, snapshot] = await Promise.all([
        api.paper(form.id),
        client.fetchQuery({ ...queries.board(), staleTime: 0 }),
      ]);
      login.throwIfAborted();
      client.setQueryData(queries.paper(form.id).queryKey, fresh);
      update((prev) => ({
        ...prev,
        pages: prev.pages.map((p) => {
          if (p.key !== form.id) return p;
          const versions = newDraft(fresh, snapshot.ponds);
          return {
            ...p,
            form: fresh,
            draft: {
              ...p.draft,
              confirmed: false,
              rows: p.draft.rows.map((r, i) => ({
                ...r,
                version: versions.rows[i].version,
                chosen: !fresh.rows[i].entryId && r.chosen,
              })),
            },
          };
        }),
      }));
      notice("已重新讀取原單和池況，請再次核對。", "info");
    } catch (error) {
      if (!login.aborted) update((prev) => ({ ...prev, problem: describe(error) }));
    } finally {
      lockRef.current = false;
      if (!login.aborted) update((prev) => ({ ...prev, saving: "" }));
    }
  }
  async function submit(body: PaperSubmit) {
    if (!active || lockRef.current || !body.confirmed) return;
    lockRef.current = true;
    const login = api.signal();
    const { form } = active;
    update((prev) => ({ ...prev, saving: "post", problem: undefined }));
    try {
      const saved = await api.submitPaper(form.id, body);
      login.throwIfAborted();
      client.setQueryData(queries.paper(saved.id).queryKey, saved);
      update((prev) => ({
        ...prev,
        pages: prev.pages.map((p) =>
          p.key === form.id
            ? {
                ...p,
                form: saved,
                posted: body.rows.length,
                draft: {
                  ...p.draft,
                  confirmed: false,
                  rows: p.draft.rows.map((r, i) =>
                    saved.rows[i].entryId ? { ...r, chosen: false } : r,
                  ),
                },
              }
            : p,
        ),
      }));
      notice(serial(form.id) + " 已核對入帳 " + body.rows.length + " 列");
      // loadBoard handles the affected pond, event, history and brood queries
      // from version changes. Paper and per-day references have independent keys.
      await Promise.all([
        client.invalidateQueries({ queryKey: ["board"] }),
        client.invalidateQueries({ queryKey: ["papers", site] }),
        client.invalidateQueries({ queryKey: ["roundReferences", site, form.date.slice(0, 7)] }),
      ]);
    } catch (error) {
      if (login.aborted) return;
      update((prev) => ({
        ...prev,
        problem: describe(error),
        pages: prev.pages.map((p) =>
          p.key === form.id ? { ...p, draft: { ...p.draft, confirmed: false } } : p,
        ),
      }));
      if (error instanceof ApiError && error.status === 409)
        await client.invalidateQueries({ queryKey: ["board"] });
    } finally {
      lockRef.current = false;
      if (!login.aborted) update((prev) => ({ ...prev, saving: "" }));
    }
  }
  return {
    state,
    active,
    manual,
    read,
    edit,
    submit,
    reload,
    remove,
    stop: () => controllerRef.current?.abort(),
    dismiss: () => update((prev) => ({ ...prev, failures: [] })),
    select: (id: string) => {
      if (!lockRef.current) update((prev) => ({ ...prev, active: id, problem: undefined }));
    },
  };
}
export type Intake = ReturnType<typeof useIntake>;
