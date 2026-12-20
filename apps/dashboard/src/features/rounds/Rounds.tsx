import { useCallback, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button, Dialog, SlideCommit, useDialogStep } from "@ui";
import type { Board, Event, Pond, RoundItem } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { sites } from "@/lib/farm";
import { localInput } from "@/lib/time";
import type { Scope } from "@/lib/workflow";
import { groups, labels, removeRow, type Cell, type Draft, type Mode } from "./draft";
import { reviewForDay, type DayReview } from "./references";
import { RoundEntry, type EntryView } from "./RoundEntry";
import { RoundReview } from "./RoundReview";
import { useRoundReferences } from "./useRoundReferences";
import "./rounds.css";

export type RoundScope = { mode: Mode; stage: Scope; date?: string };
type Props = {
  scope?: RoundScope;
  board: Board;
  site: Pond["site"];
  save: (items: RoundItem[]) => Promise<void>;
  close: () => void;
};

type Cache = Partial<Record<Mode, Draft>>;
const count = (draft?: Draft) => Object.keys(draft?.rows ?? {}).length;

export function Rounds(props: Props) {
  return <RoundDialog {...props} key={props.site} />;
}

function RoundDialog({ board, site, save, close, scope }: Props) {
  const { inspect } = useApp();
  const original = useRef<Event | undefined>(undefined);
  const [confirmed, setConfirmed] = useState<Record<string, boolean>>({});
  const [cache, setCache] = useWorkspaceState<Cache>(
    "rounds/" + site + (scope ? "/" + scope.stage + (scope.date ? "/" + scope.date : "") : ""),
    {},
  );
  const [restored] = useState(cache);
  const [initial] = useState<Draft>(() => ({
    when: scope?.date ? scope.date + localInput().slice(10) : localInput(),
    kind: "routine",
    rows: {},
  }));
  const [mode, setMode] = useState<Mode>(
    scope?.mode ??
      (site === "hualien" && count(cache.feed) && !count(cache.water) ? "feed" : "water"),
  );
  const [view, setView] = useState<EntryView>({
    section: 0,
    zone: "",
    query: "",
    optionsOpen: false,
  });
  const [open, setOpen] = useState(true);
  const [checking, switchStep] = useDialogStep<"review">();
  const body = useRef<HTMLDivElement>(null);
  const saving = useRef(false);
  const [submission, setSubmission] = useState<DayReview>();
  const [problem, setProblem] = useState("");
  const pending = submission !== undefined;
  const draft = submission?.draft ?? cache[mode] ?? initial;
  const total = count(draft);
  const hasRestoredRows = Object.values(draft.rows).some(
    ({ entry }) => restored[mode]?.rows[entry.pond]?.entry.id === entry.id,
  );
  const references = useRoundReferences({ board, site, mode, draft, enabled: open && !pending });
  // A successful write refreshes the board before save() resolves. Keep the
  // submitted snapshot visible through that refresh and the exit animation.
  const review =
    submission ??
    (checking ? reviewForDay({ board, site, mode, draft, references, confirmed }) : undefined);
  const canSubmit = !!review?.items.length && references.ready && !review.unconfirmed;

  const openOriginal = useCallback((event: Event) => {
    original.current = event;
    setOpen(false);
  }, []);

  const update = useCallback(
    (change: (value: Draft) => Draft) => {
      setCache((prev) => ({ ...prev, [mode]: change(prev[mode] ?? initial) }));
    },
    [setCache, mode, initial],
  );

  function returnToEdit(code?: string, key?: Cell) {
    if (saving.current) return;
    switchStep(undefined, body.current);
    setProblem("");
    if (!code) {
      setView({ ...view, optionsOpen: true });
      return;
    }
    const section =
      mode === "water" && key
        ? Math.max(
            0,
            groups[site].findIndex((keys) => keys.includes(key)),
          )
        : view.section;
    setView({ section, query: code, zone: "", optionsOpen: view.optionsOpen || !key });
    // Wait for the selected column and filtered pond to mount.
    requestAnimationFrame(() => {
      const selector = key
        ? 'input[aria-label="' + CSS.escape(code + " " + labels[key][0]) + '"]'
        : ".time-trigger";
      body.current?.querySelector<HTMLElement>(selector)?.focus();
    });
  }

  function removeLocked(code: string) {
    if (saving.current) return;
    update((prev) => removeRow(prev, code));
    setProblem("");
    if (total === 1) switchStep(undefined, body.current);
  }

  async function submit() {
    if (!review || !canSubmit || saving.current) return;
    saving.current = true;
    setSubmission(review);
    setProblem("");
    try {
      await save(review.items);
      setCache((prev) => ({ ...prev, [mode]: undefined }));
      setOpen(false);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "尚未確認寫入結果。已保留巡池資料，請稍後重試。");
      saving.current = false;
      setSubmission(undefined);
    }
  }

  function leave() {
    setCache((prev) => ({
      water: count(prev.water) ? prev.water : undefined,
      feed: count(prev.feed) ? prev.feed : undefined,
    }));
    close();
    if (original.current) inspect(original.current);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      wide
      textSizeControl
      busy={pending}
      onExited={leave}
      title="批次巡池"
      description={
        sites[site] +
        " · " +
        (review
          ? "請確認每一池的紀錄"
          : hasRestoredRows
            ? "已接續草稿，請核對巡池時間"
            : "同一次巡池使用相同的台北時間")
      }
      footer={
        review ? (
          <>
            <Button disabled={pending} onClick={() => returnToEdit()}>
              <ArrowLeft size={16} />
              返回修改
            </Button>
            {review.items.length > 1 ? (
              <SlideCommit
                label="確認送出"
                action="送出"
                loading={pending}
                disabled={!canSubmit}
                onCommit={submit}
              />
            ) : (
              <Button variant="primary" loading={pending} disabled={!canSubmit} onClick={submit}>
                確認送出
              </Button>
            )}
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {total ? "保留草稿" : "取消"}
            </Button>
            <Button
              variant="primary"
              disabled={!total || !references.ready}
              onClick={() => {
                setConfirmed({});
                switchStep("review", body.current);
              }}
            >
              {total ? "核對 " + total + " 池" : "核對紀錄"}
            </Button>
          </>
        )
      }
    >
      <div className="rounds" ref={body}>
        {review ? (
          <RoundReview
            review={review}
            referenceStatus={references.status}
            pending={pending}
            problem={problem}
            inspect={openOriginal}
            edit={returnToEdit}
            remove={removeLocked}
            confirm={(code, checked) => setConfirmed((prev) => ({ ...prev, [code]: checked }))}
          />
        ) : (
          <RoundEntry
            board={board}
            site={site}
            stage={scope?.stage ?? "field"}
            mode={mode}
            switchMode={!scope && site === "hualien" ? setMode : undefined}
            otherCount={count(cache[mode === "water" ? "feed" : "water"])}
            draft={draft}
            update={update}
            view={view}
            setView={setView}
            references={references}
            inspect={openOriginal}
          />
        )}
      </div>
    </Dialog>
  );
}
