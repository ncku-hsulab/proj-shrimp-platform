import { memo, useState, type KeyboardEvent } from "react";
import { Eraser } from "lucide-react";
import type { Event, Pond } from "@/api/types";
import { shortDate } from "@/lib/time";
import { ExistingEntries } from "./ExistingEntries";
import type { DayReference } from "./references";
import {
  labels,
  lockedReason,
  reported,
  type Cell,
  type Draft,
  type DraftRow,
  type Mode,
} from "./draft";

type GridActions = {
  columns: Cell[];
  edit: (p: Pond, key: Cell, value: string) => void;
  clear: (code: string) => void;
  inspect?: (event: Event) => void;
  adopt?: (pond: Pond, sample: NonNullable<DayReference["sample"]>) => void;
};

function nextCell(event: KeyboardEvent<HTMLInputElement>) {
  if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
  if (!["Enter", "ArrowUp", "ArrowDown"].includes(event.key)) return;
  event.preventDefault();
  const field = event.currentTarget;
  const grid = field.closest("table");
  if (!grid) return;
  const column = Array.from(
    grid.querySelectorAll<HTMLInputElement>(
      'input[data-cell="' + field.dataset.cell + '"]:enabled',
    ),
  );
  const back = event.key === "ArrowUp" || (event.key === "Enter" && event.shiftKey);
  column[column.indexOf(field) + (back ? -1 : 1)]?.focus();
}

function SampleHint({
  pond,
  row,
  existing,
  adopt,
}: {
  pond: Pond;
  row?: DraftRow;
  existing?: DayReference;
  adopt?: GridActions["adopt"];
}) {
  if (row?.sampleAt)
    return <small className="rounds-source">沿用 {shortDate(row.sampleAt)} 秤重料號</small>;
  if (row?.values.code) return null;
  if (existing?.mixedCodes)
    return <small className="rounds-source">本月多種料號，請核對後自填</small>;
  const sample = existing?.sample;
  if (!sample || !adopt) return null;
  const date = shortDate(sample.at);
  return (
    <button
      type="button"
      className="rounds-adopt"
      aria-label={pond.code + " 沿用 " + date + " 秤重料號 " + sample.code}
      onClick={() => adopt(pond, sample)}
    >
      沿用 {sample.code} · {date} 秤重
    </button>
  );
}

const GridRow = memo(function GridRow({
  pond,
  row,
  columns,
  edit,
  clear,
  disabled,
  notice,
  existing,
  inspect,
  adopt,
}: GridActions & {
  pond: Pond;
  row?: DraftRow;
  disabled: boolean;
  notice?: string;
  existing?: DayReference;
}) {
  const [expanded, show] = useState(false);
  const prior = existing?.count && inspect ? existing : undefined;
  const values = row?.values;
  return (
    <>
      <tr className={disabled ? "rounds-locked" : row ? "rounds-filled" : ""}>
        <th scope="row">
          {pond.code}
          {prior ? (
            <button
              type="button"
              className="rounds-existing"
              aria-expanded={expanded}
              aria-label={
                pond.code + " " + (notice ?? "已登同類 " + prior.count + " 筆") + "，查閱原單"
              }
              onClick={() => show(!expanded)}
            >
              {notice ?? "已登同類 " + prior.count + " 筆"}
            </button>
          ) : (
            <small>{notice ?? (pond.status === "holding" ? "蓄養中" : pond.zone)}</small>
          )}
        </th>
        {columns.map((key) => {
          const [label, unit] = labels[key];
          const isText = key === "code" || key === "color";
          const name = pond.code + " " + label;
          return (
            <td key={key}>
              <span aria-hidden="true">
                {label} {unit}
              </span>
              {key === "stopped" ? (
                <label className="rounds-stop">
                  <input
                    type="checkbox"
                    aria-label={name}
                    checked={Boolean(values?.stopped)}
                    disabled={disabled || !!values?.code || !!values?.offered}
                    onChange={(e) => edit(pond, key, e.target.checked ? "yes" : "")}
                  />
                  停餌
                </label>
              ) : (
                <input
                  type="text"
                  data-cell={key}
                  list={key === "code" ? "rounds-feed-items" : undefined}
                  aria-label={name}
                  autoComplete="off"
                  enterKeyHint="next"
                  spellCheck={false}
                  inputMode={isText ? "text" : "decimal"}
                  disabled={disabled || !!values?.stopped}
                  value={values?.[key] ?? ""}
                  onFocus={(e) => e.currentTarget.select()}
                  onKeyDown={nextCell}
                  onChange={(e) => edit(pond, key, e.target.value)}
                />
              )}
              {key === "code" && !disabled && !values?.stopped && (
                <SampleHint pond={pond} row={row} existing={existing} adopt={adopt} />
              )}
            </td>
          );
        })}
        <td className="rounds-clear">
          {row && (
            <button
              type="button"
              aria-label={"清除 " + pond.code}
              title="清除此池本次輸入"
              onClick={() => clear(pond.code)}
            >
              <Eraser size={16} aria-hidden="true" />
            </button>
          )}
        </td>
      </tr>
      {expanded && prior && inspect && (
        <tr className="rounds-expanded">
          <td colSpan={columns.length + 2}>
            <ExistingEntries existing={prior} inspect={inspect} />
          </td>
        </tr>
      )}
    </>
  );
});

export function RoundGrid({
  ponds,
  mode,
  draft,
  boardTime,
  references,
  ...actions
}: GridActions & {
  ponds: Pond[];
  mode: Mode;
  draft: Draft;
  boardTime: string;
  references?: ReadonlyMap<string, DayReference>;
}) {
  return (
    <table
      className={"rounds-table rounds-" + mode}
      aria-label={mode === "water" ? "水質巡池表" : "每日投餵表"}
    >
      <thead>
        <tr>
          <th scope="col">池位</th>
          {actions.columns.map((key) => (
            <th key={key} scope="col">
              {labels[key][0]}
              <small>{labels[key][1]}</small>
            </th>
          ))}
          <th scope="col">
            <span className="sr-only">清除</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {ponds.map((p) => {
          const row = draft.rows[p.code];
          const changed = !!row && !!lockedReason(row, p, mode);
          const existing = references?.get(p.code);
          const duplicate =
            mode === "feed" && (!!existing?.count || reported(p, draft.when, boardTime));
          return (
            <GridRow
              {...actions}
              pond={p}
              existing={existing}
              row={row}
              key={[p.code, mode, draft.kind, draft.when.slice(0, 10)].join("-")}
              disabled={changed || duplicate}
              notice={changed ? "已變更" : duplicate ? "當日已登記" : undefined}
            />
          );
        })}
      </tbody>
    </table>
  );
}
