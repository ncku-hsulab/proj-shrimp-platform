import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ChevronDown, Droplets, Utensils } from "lucide-react";
import { Button, Dialog, Field } from "@ui";
import type { Board, Pond, RoundItem, Water } from "@/api/types";
import { useWorkspaceState } from "@/app/state";
import { matchesPond, sites, waterKinds } from "@/lib/farm";
import { localInput } from "@/lib/time";
import {
  editCell,
  eligible,
  feedCells,
  groups,
  labels,
  removeRow,
  reviewRound,
  type Cell,
  type Draft,
  type Mode,
} from "./draft";
import { RoundGrid } from "./RoundGrid";
import "./rounds.css";

type Props = {
  board: Board;
  site: Pond["site"];
  save: (items: RoundItem[]) => Promise<void>;
  close: () => void;
};

type Cache = Partial<Record<Mode, Draft>>;
const count = (draft?: Draft) => Object.keys(draft?.rows ?? {}).length;
const sections = ["常用", "其他與 pH 範圍", "菌數與水色"];
const modes = { water: "水質", feed: "每日投餵" };

export function Rounds(props: Props) {
  return <RoundDialog {...props} key={props.site} />;
}

function RoundDialog({ board, site, save, close }: Props) {
  const [cache, setCache] = useWorkspaceState<Cache>("rounds/" + site, {});
  const [restored] = useState(cache);
  const [initial] = useState<Draft>(() => ({ when: localInput(), kind: "routine", rows: {} }));
  const [mode, setMode] = useState<Mode>(
    site === "hualien" && count(cache.feed) && !count(cache.water) ? "feed" : "water",
  );
  const [section, setSection] = useState(0);
  const [zone, setZone] = useState("");
  const [query, setQuery] = useState("");
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsId = useId();
  const [open, setOpen] = useState(true);
  const [checking, setChecking] = useState(false);
  // Saving also refreshes the board. Keep showing what was actually submitted
  // until the request resolves, so our own writes don't look like conflicts.
  const [submission, setSubmission] = useState<{
    draft: Draft;
    review: ReturnType<typeof reviewRound>;
  }>();
  const pending = submission !== undefined;
  const [problem, setProblem] = useState("");
  const saving = useRef(false);
  const reviewHead = useRef<HTMLHeadingElement>(null);
  const errorBox = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLDivElement>(null);
  const draft = submission?.draft ?? cache[mode] ?? initial;
  const total = count(draft);
  const hasRestoredRows = Object.values(draft.rows).some(
    ({ entry }) => restored[mode]?.rows[entry.pond]?.entry.id === entry.id,
  );
  const water = mode === "water";
  const ponds = board.ponds.filter((p) => p.site === site && eligible(p, mode));
  const zones = Array.from(new Set(ponds.map((p) => p.zone)));
  const visible = ponds.filter(
    (p) =>
      (!zone || p.zone === zone) && (!query.trim() || matchesPond(p, query.trim(), board.batches)),
  );
  const hidden = total - visible.filter((p) => draft.rows[p.code]).length;
  const columns = water ? groups[site][section] : feedCells;
  const review =
    submission?.review ?? (checking ? reviewRound(board, site, mode, draft) : undefined);
  const problems = review?.rows.filter((row) => row.problem);

  const update = useCallback(
    (change: (value: Draft) => Draft) => {
      setCache((prev) => ({ ...prev, [mode]: change(prev[mode] ?? initial) }));
    },
    [setCache, mode, initial],
  );
  const edit = useCallback(
    (pond: Pond, cell: Cell, value: string) => {
      update((prev) => editCell(prev, pond, cell, value));
    },
    [update],
  );
  const clear = useCallback(
    (code: string) => {
      update((prev) => removeRow(prev, code));
      setProblem("");
    },
    [update],
  );

  useEffect(() => {
    if (checking) reviewHead.current?.focus();
  }, [checking]);
  useEffect(() => {
    if (problem) errorBox.current?.focus();
  }, [problem]);

  function resetFilter() {
    setZone("");
    setQuery("");
  }
  function returnToEdit(code?: string, key?: Cell) {
    setChecking(false);
    setProblem("");
    if (!code) {
      setOptionsOpen(true);
      return;
    }
    setZone("");
    setQuery(code);
    if (!key) setOptionsOpen(true);
    if (water && key)
      setSection(
        Math.max(
          0,
          groups[site].findIndex((keys) => keys.includes(key)),
        ),
      );
    requestAnimationFrame(() => {
      const field = key ? code + " " + labels[key][0] : "巡池時間（台北）";
      editor.current
        ?.querySelector<HTMLInputElement>('input[aria-label="' + CSS.escape(field) + '"]')
        ?.focus();
    });
  }

  async function submit() {
    if (!review?.items.length || saving.current) return;
    saving.current = true;
    setSubmission({ draft, review });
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
  }

  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      wide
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
            <Button
              variant="primary"
              loading={pending}
              disabled={!review.items.length}
              onClick={submit}
            >
              確認送出
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {total ? "保留草稿" : "取消"}
            </Button>
            <Button variant="primary" disabled={!total} onClick={() => setChecking(true)}>
              {total ? "核對 " + total + " 池" : "核對紀錄"}
            </Button>
          </>
        )
      }
    >
      {review ? (
        <div className="rounds">
          <h3 tabIndex={-1} ref={reviewHead}>
            {water ? waterKinds[draft.kind] : ""}
            {modes[mode]} · {total} 池
          </h3>
          <p className="rounds-time">{draft.when.replace("T", " ")}（台北）</p>
          {problem && (
            <div className="alert" role="alert" tabIndex={-1} ref={errorBox}>
              {problem}
            </div>
          )}
          {review.error && (
            <div className="alert" role="alert">
              {review.error}
            </div>
          )}
          {problems && problems.length > 0 && (
            <p className="error" role="alert">
              有 {problems.length} 池需修正，請先核對 {problems[0].code}。
            </p>
          )}
          <ul className="rounds-review">
            {review.rows.map((row) => (
              <li key={row.code}>
                <strong>{row.code}</strong>
                <div>
                  {row.summary}
                  {row.problem && <p className="error">{row.problem.error}</p>}
                </div>
                {row.locked ? (
                  <button
                    type="button"
                    className="inline-link"
                    disabled={pending}
                    aria-label={"清除 " + row.code + " 草稿"}
                    onClick={() => {
                      clear(row.code);
                      if (total === 1) setChecking(false);
                    }}
                  >
                    清除此列
                  </button>
                ) : (
                  <button
                    type="button"
                    className="inline-link"
                    aria-label={"修改 " + row.code}
                    disabled={pending}
                    onClick={() =>
                      returnToEdit(
                        row.code,
                        row.problem
                          ? row.problem.cell
                          : (Object.keys(draft.rows[row.code].values)[0] as Cell),
                      )
                    }
                  >
                    修改
                  </button>
                )}
              </li>
            ))}
          </ul>
          <p className="fine">只送出以上紀錄。若有重複或錯誤，整批不寫入。</p>
        </div>
      ) : (
        <div className="rounds" ref={editor}>
          {site === "hualien" && (
            <fieldset className="segments" aria-label="巡池項目">
              {(["water", "feed"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={mode === key}
                  onClick={() => {
                    if (mode !== key) {
                      setMode(key);
                      resetFilter();
                    }
                  }}
                >
                  {key === "water" ? <Droplets size={15} /> : <Utensils size={15} />}
                  {modes[key]}
                  {key !== mode && count(cache[key]) > 0 && <small>草稿 {count(cache[key])}</small>}
                </button>
              ))}
            </fieldset>
          )}
          <button
            className="rounds-toggle"
            type="button"
            aria-expanded={optionsOpen}
            aria-controls={optionsId}
            onClick={() => setOptionsOpen(!optionsOpen)}
          >
            <span>
              {draft.when.replace("T", " ").slice(5) || "請選巡池時間"}
              {water ? " · " + waterKinds[draft.kind] : ""}
            </span>
            <span>
              {zone || query ? "已篩選" : "時間與篩選"} <ChevronDown size={15} aria-hidden="true" />
            </span>
          </button>
          <div
            id={optionsId}
            data-expanded={optionsOpen}
            className={"rounds-options" + (water ? "" : " feed")}
          >
            <Field label="巡池時間（台北）" className="rounds-when">
              <input
                type="datetime-local"
                aria-label="巡池時間（台北）"
                min="1900-01-01T00:00"
                max={localInput()}
                required
                value={draft.when}
                onChange={(e) => update((prev) => ({ ...prev, when: e.target.value }))}
              />
            </Field>
            {water && (
              <Field label="量測類別">
                <select
                  value={draft.kind}
                  onChange={(e) =>
                    update((prev) => ({ ...prev, kind: e.target.value as Water["kind"] }))
                  }
                >
                  {Object.entries(waterKinds).map(([key, value]) => (
                    <option value={key} key={key}>
                      {value}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="區域">
              <select value={zone} onChange={(e) => setZone(e.target.value)}>
                <option value="">全部區域</option>
                {zones.map((z) => (
                  <option key={z}>{z}</option>
                ))}
              </select>
            </Field>
            <Field label="搜尋池位" className="rounds-search">
              <input
                type="search"
                value={query}
                placeholder="池號或批次"
                onChange={(e) => setQuery(e.target.value)}
              />
            </Field>
          </div>
          {water ? (
            <fieldset className="rounds-tabs" aria-label="量測欄位">
              {sections.map((text, i) => (
                <button
                  type="button"
                  key={text}
                  aria-pressed={i === section}
                  onClick={() => setSection(i)}
                >
                  {text}
                </button>
              ))}
            </fieldset>
          ) : null}
          <p className="fine">
            {water
              ? "未量測請留白，實測 0 請填 0。"
              : "每池每天一筆。混料或其他單位請用單池投餵紀錄。"}
            <span className="rounds-keys">Enter 跳至下一池，Tab 移至下一欄。</span>
          </p>
          {hidden > 0 && (
            <output className="hint">
              另有 {hidden} 池已填寫，一併列入核對。
              {(zone || query) && (
                <button type="button" className="inline-link" onClick={resetFilter}>
                  取消篩選
                </button>
              )}
            </output>
          )}
          {visible.length ? (
            <RoundGrid
              columns={columns}
              ponds={visible}
              mode={mode}
              draft={draft}
              edit={edit}
              clear={clear}
              boardTime={board.now}
            />
          ) : (
            <p className="rounds-empty">
              {zone || query ? "查無符合的池位。" : "目前沒有可登記的池位。"}
              {(zone || query) && (
                <button type="button" className="inline-link" onClick={resetFilter}>
                  取消篩選
                </button>
              )}
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
