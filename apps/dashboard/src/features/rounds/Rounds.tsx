import { inStage, type Scope } from "@/lib/workflow";
import { isAdditive } from "@/features/materials/catalog";
import { TimeField } from "@/components/TimeField";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/app/context";
import { ArrowLeft, ChevronDown, Droplets, Utensils } from "lucide-react";
import { AutoHeight, Button, Dialog, Field } from "@ui";
import type { Board, Event, Pond, RoundItem, Water } from "@/api/types";
import { useWorkspaceState } from "@/app/state";
import { matchesPond, sites, waterKinds } from "@/lib/farm";
import { localInput, shortDate, today } from "@/lib/time";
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
import { ExistingEntries } from "./ExistingEntries";
import {
  siteVersions,
  matchReferences,
  applySampleCode,
  changeDate,
  type DayReference,
} from "./references";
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
const sections = ["常用", "其他與 pH 範圍", "菌數與水色"];
const modes = { water: "水質", feed: "每日投餵" };

export function Rounds(props: Props) {
  return <RoundDialog {...props} key={props.site} />;
}

function RoundDialog({ board, site, save, close, scope }: Props) {
  const { client, queries, inspect } = useApp();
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
  const date = draft.when.slice(0, 10);
  const validDate = date.length === 10 && date >= "1900-01-01" && date <= today();
  const versions = useMemo(() => siteVersions(board, site), [board, site]);
  const materials = useQuery({ ...queries.materials(site), enabled: mode === "feed" });
  const references = useQuery({
    ...queries.roundReferences(site, date, versions),
    enabled: validDate && !pending && open,
  });
  const { byPond, dailyEntries, stale } = useMemo(
    () => matchReferences(board, site, date, mode, draft.kind, references.data),
    [board, site, date, mode, draft.kind, references.data],
  );
  const ready = validDate && references.isSuccess && !stale;
  async function retryReferences() {
    if (stale) {
      const { queryKey } = queries.board();
      await client.invalidateQueries({ queryKey });
      const current = client.getQueryData(queryKey);
      // A new board version already triggers a new query. Otherwise retry
      // this lookup too, e.g. if an old response raced with the board.
      if (!current || siteVersions(current, site) !== versions) return;
    }
    await references.refetch();
  }
  const referenceStatus =
    !pending && !ready ? (
      <div className="fine rounds-check-status" aria-live="polite">
        {!validDate ? (
          "請選擇有效的巡池日期。"
        ) : stale || references.isError ? (
          <>
            {stale ? "池況已有更新，請重新核對。" : "未取得當天的紀錄，草稿會保留。"}
            <button
              type="button"
              className="inline-link"
              disabled={references.isFetching}
              onClick={() => void retryReferences()}
            >
              重新核對
            </button>
          </>
        ) : (
          <output>核對當日紀錄中…</output>
        )}
      </div>
    ) : null;
  const hasRestoredRows = Object.values(draft.rows).some(
    ({ entry }) => restored[mode]?.rows[entry.pond]?.entry.id === entry.id,
  );
  const water = mode === "water";
  const ponds = board.ponds.filter(
    (p) => inStage(p, site, scope?.stage ?? "field") && eligible(p, mode),
  );
  const zones = Array.from(new Set(ponds.map((p) => p.zone)));
  const visible = ponds.filter(
    (p) =>
      (!zone || p.zone === zone) && (!query.trim() || matchesPond(p, query.trim(), board.batches)),
  );
  const hidden = total - visible.filter((p) => draft.rows[p.code]).length;
  const columns = water ? groups[site][section] : feedCells;
  const review =
    submission?.review ??
    (checking ? reviewRound(board, site, mode, draft, localInput(), dailyEntries) : undefined);
  const problems = review?.rows.filter((row) => row.problem);
  const unconfirmed =
    water &&
    review?.rows.some(
      ({ code, problem }) => !problem && !!byPond.get(code)?.count && !confirmed[code],
    );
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
  const edit = useCallback(
    (pond: Pond, cell: Cell, value: string) => {
      update((prev) => editCell(prev, pond, cell, value));
    },
    [update],
  );
  const adopt = useCallback(
    (pond: Pond, sample: NonNullable<DayReference["sample"]>) => {
      update((prev) => applySampleCode(prev, pond, sample));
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
    if (!review?.items.length || saving.current || !ready || unconfirmed) return;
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
    if (original.current) inspect(original.current);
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
              disabled={!review.items.length || !ready || unconfirmed}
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
            <Button
              variant="primary"
              disabled={!total || !ready}
              onClick={() => {
                setConfirmed({});
                setChecking(true);
              }}
            >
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
          {referenceStatus}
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
            {review.rows.map((row) => {
              const existing = byPond.get(row.code);
              const sampleAt = draft.rows[row.code].sampleAt;
              return (
                <li key={row.code}>
                  <strong>{row.code}</strong>
                  <div>
                    {row.summary}
                    {sampleAt && (
                      <small className="rounds-source">
                        料號沿用 {shortDate(sampleAt)} 秤重紀錄
                      </small>
                    )}
                    {!pending && existing && existing.count > 0 && (
                      <>
                        <details className="rounds-recheck">
                          <summary>
                            當日{water ? waterKinds[draft.kind] : "投餵"}已登 {existing.count} 筆 ·
                            核對原單
                          </summary>
                          <ExistingEntries existing={existing} inspect={openOriginal} />
                        </details>
                        {water && !row.problem && (
                          <label className="choice rounds-confirm">
                            <input
                              type="checkbox"
                              checked={!!confirmed[row.code]}
                              onChange={(e) =>
                                setConfirmed({ ...confirmed, [row.code]: e.target.checked })
                              }
                            />
                            {row.code} 另記一筆{waterKinds[draft.kind]}量測
                          </label>
                        )}
                      </>
                    )}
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
              );
            })}
          </ul>
          <p className="fine">
            {unconfirmed
              ? "補資料請更正人工原單，感測紀錄僅供查閱。若為另一次量測，請勾選「另記一筆」。"
              : "只送出以上紀錄。任一池有誤，整批不寫入。"}
          </p>
        </div>
      ) : (
        <div className="rounds" ref={editor}>
          {!scope && site === "hualien" && (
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
          <AutoHeight className="rounds-reveal">
            <div
              id={optionsId}
              data-expanded={optionsOpen}
              className={"rounds-options" + (water ? "" : " feed")}
            >
              <TimeField
                title="巡池時間"
                className="rounds-when"
                min="1900-01-01T00:00"
                value={draft.when}
                onChange={(when) => update((prev) => changeDate(prev, when))}
              />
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
          </AutoHeight>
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
          {referenceStatus}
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
          {!water && (
            <datalist id="rounds-feed-items">
              {materials.data?.items
                .filter(
                  ({ item: m }) =>
                    m.active && !isAdditive(m) && (m.unit === "kg" || m.unit === "g"),
                )
                .map(({ item: m }) => (
                  <option key={m.id} value={m.code}>
                    {m.name}
                  </option>
                ))}
            </datalist>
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
              references={byPond}
              inspect={openOriginal}
              adopt={adopt}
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
