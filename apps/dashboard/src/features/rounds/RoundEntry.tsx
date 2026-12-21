import { useCallback, useId, useMemo } from "react";
import { ChevronDown, Droplets, Utensils } from "lucide-react";
import { AutoHeight, Field, Segments, Selector } from "@ui";
import type { Board, Event, Pond, Water } from "@/api/types";
import { TimeField } from "@/components/TimeField";
import { matchesPond, waterKinds } from "@/lib/farm";
import { inStage, type Scope } from "@/lib/workflow";
import {
  editCell,
  eligible,
  feedCells,
  groups,
  modeLabels,
  removeRow,
  type Cell,
  type Draft,
  type Mode,
} from "./draft";
import { applySampleCode, changeDate, type DayReference } from "./references";
import { PreviousDay } from "./PreviousDay";
import { ReferenceStatus } from "./ExistingEntries";
import { RoundGrid } from "./RoundGrid";
import type { RoundLookups } from "./useRoundReferences";

const sections = ["常用", "其他與 pH 範圍", "菌數與水色"];

// The dialog keeps this view while the review step replaces the grid.
export type EntryView = {
  section: number;
  zone: string;
  query: string;
  optionsOpen: boolean;
};

type Props = {
  board: Board;
  site: Pond["site"];
  stage: Scope;
  mode: Mode;
  switchMode?: (mode: Mode) => void;
  otherCount: number;
  draft: Draft;
  update: (change: (draft: Draft) => Draft) => void;
  view: EntryView;
  setView: (view: EntryView) => void;
  references: RoundLookups;
  inspect: (event: Event) => void;
};

export function RoundEntry({
  board,
  site,
  stage,
  mode,
  switchMode,
  otherCount,
  draft,
  update,
  view,
  setView,
  references,
  inspect,
}: Props) {
  const optionsId = useId();
  const { section, zone, query, optionsOpen } = view;
  const water = mode === "water";
  const columns = water ? groups[site][section] : feedCells;
  const ponds = useMemo(
    () => board.ponds.filter((pond) => inStage(pond, site, stage) && eligible(pond, mode)),
    [board.ponds, site, stage, mode],
  );
  const zones = Array.from(new Set(ponds.map((p) => p.zone)));
  const visible = useMemo(() => {
    const term = query.trim();
    return ponds.filter(
      (pond) => (!zone || pond.zone === zone) && (!term || matchesPond(pond, term, board.batches)),
    );
  }, [ponds, zone, query, board.batches]);
  const hidden = Object.keys(draft.rows).length - visible.filter((p) => draft.rows[p.code]).length;
  function changeView(patch: Partial<EntryView>) {
    setView({ ...view, ...patch });
  }
  function resetFilter() {
    changeView({ zone: "", query: "" });
  }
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
    },
    [update],
  );

  return (
    <>
      {switchMode && (
        <Segments
          name="巡池項目"
          indicator="capsule"
          value={mode}
          choose={(key) => {
            switchMode(key);
            resetFilter();
          }}
          items={(["water", "feed"] as const).map((key) => {
            const drafts = key === mode ? 0 : otherCount;
            return {
              value: key,
              label: (
                <>
                  {key === "water" ? <Droplets size={15} /> : <Utensils size={15} />}
                  {modeLabels[key]}
                  {drafts > 0 && <small>草稿 {drafts}</small>}
                </>
              ),
            };
          })}
        />
      )}
      <button
        className="rounds-toggle"
        data-step="review"
        type="button"
        aria-expanded={optionsOpen}
        aria-controls={optionsId}
        onClick={() => changeView({ optionsOpen: !optionsOpen })}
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
              <Selector
                value={draft.kind}
                onValueChange={(nextChoice) =>
                  update((prev) => ({ ...prev, kind: nextChoice as Water["kind"] }))
                }
              >
                {Object.entries(waterKinds).map(([key, value]) => (
                  <option value={key} key={key}>
                    {value}
                  </option>
                ))}
              </Selector>
            </Field>
          )}
          <Field label="區域">
            <Selector value={zone} onValueChange={(nextChoice) => changeView({ zone: nextChoice })}>
              <option value="">全部區域</option>
              {zones.map((z) => (
                <option key={z}>{z}</option>
              ))}
            </Selector>
          </Field>
          <Field label="搜尋池位" className="rounds-search">
            <input
              type="search"
              value={query}
              placeholder="池號或批次"
              onChange={(e) => changeView({ query: e.target.value })}
            />
          </Field>
        </div>
      </AutoHeight>
      {water ? (
        <Segments
          name="量測欄位"
          indicator="capsule"
          value={String(section)}
          choose={(value) => changeView({ section: Number(value) })}
          items={sections.map((label, index) => ({ value: String(index), label }))}
        />
      ) : null}
      <p className="fine">
        {water ? "未量測請留白，實測 0 請填 0。" : "每池每天一筆。混料或其他單位請用單池投餵紀錄。"}
        <span className="rounds-keys">Enter 跳至下一池，Tab 移至下一欄。</span>
      </p>
      <ReferenceStatus state={references.status} />
      {!water && references.ready && (
        <PreviousDay
          key={draft.when.slice(0, 10)}
          board={board}
          site={site}
          ponds={visible}
          draft={draft}
          references={references}
          update={update}
        />
      )}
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
          feeds={references.feeds}
          columns={columns}
          ponds={visible}
          mode={mode}
          draft={draft}
          edit={edit}
          clear={clear}
          boardTime={board.now}
          references={references.byPond}
          inspect={inspect}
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
    </>
  );
}
