import { PondCode } from "@/components/PondCode";
import { Reveal, Selector, SpringCheck } from "@ui";
import { useState } from "react";
import { Check, MessageSquareText, TriangleAlert } from "lucide-react";
import type { PaperForm } from "@/api/types";
import type { Field, FieldKey, Values } from "../schema";
import { shortTime } from "../common";
import { actualDay, differs, entryValue, storedTime, type ReviewRow } from "./reading";

type Change = (key: FieldKey, value: string) => void;
function valueFor(key: FieldKey, value: string, values: Values): Values {
  return { ...values, [key]: { value, uncertain: false } };
}
function FieldInput({
  field,
  values,
  prefix,
  change,
}: {
  field: Field;
  values: Values;
  prefix: string;
  change: Change;
}) {
  const { key, label } = field;
  const value = values[key]?.value ?? "";
  const uncertain = values[key]?.uncertain;
  const name = prefix + " " + label;
  const title = label + (field.type === "number" && field.unit ? " " + field.unit : "");
  return (
    <div className="review-cell" data-uncertain={uncertain || undefined}>
      <label>
        <span>{title}</span>
        {field.type === "mark" ? (
          <Selector
            aria-label={name}
            value={value}
            aria-invalid={!!uncertain}
            onValueChange={(nextChoice) => change(key, nextChoice)}
          >
            <option value="">—</option>
            {field.choices.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Selector>
        ) : (
          <input
            aria-label={name}
            value={value}
            inputMode={field.decimals ? "decimal" : "numeric"}
            type="text"
            aria-invalid={!!uncertain}
            maxLength={20}
            autoComplete="off"
            placeholder={uncertain ? "待核" : "—"}
            onChange={(e) => change(key, e.target.value.normalize("NFKC"))}
          />
        )}
      </label>
      {uncertain && (
        <button
          className="mark-blank"
          type="button"
          aria-label={name + " 確認留白"}
          onClick={() => change(key, "")}
        >
          留白
        </button>
      )}
    </div>
  );
}
type ClockProps = {
  form: PaperForm;
  values: Values;
  update: (v: Values) => void;
  focus: () => void;
};
export function Clock({ form, values, update, focus }: ClockProps) {
  const original = storedTime(form);
  const overnight = values.overnight;
  const nextDay = overnight?.value === "yes";
  const cross = nextDay || overnight?.uncertain || (form.kind === "feed" && form.site === "annan");
  if (form.at && original) {
    const mismatch =
      (["hour", "minute"] as const).some(
        (k) => values[k]?.value && Number(values[k]?.value) !== Number(original[k]),
      ) || !!(nextDay && !original.overnight);
    return (
      <div className="fixed-time">
        原單時間 {form.at.slice(0, 10)} {shortTime(form.at)}{" "}
        {mismatch && <strong>掃描時間不同，請核對原單</strong>}
      </div>
    );
  }
  return (
    <fieldset className="paper-clock">
      <legend className="sr-only">台北現場時間</legend>
      <span>現場時間</span>
      {(["hour", "minute"] as const).map((key, i) => (
        <label key={key}>
          {i === 1 && <span>:</span>}
          <input
            type="text"
            onFocus={focus}
            inputMode="numeric"
            autoComplete="off"
            maxLength={2}
            placeholder={i === 0 ? "時" : "分"}
            aria-label={"現場時間" + (i ? "分" : "時")}
            value={values[key]?.value ?? ""}
            aria-invalid={!!values[key]?.uncertain}
            onChange={(e) =>
              update(valueFor(key, e.target.value.normalize("NFKC").replace(/\D/g, ""), values))
            }
          />
        </label>
      ))}
      {cross && (
        <label className="carry-day" data-uncertain={overnight?.uncertain || undefined}>
          <SpringCheck
            onFocus={focus}
            aria-invalid={overnight?.uncertain || undefined}
            checked={nextDay}
            onChange={(e) => update(valueFor("overnight", e.target.checked ? "yes" : "", values))}
          />
          翌日 {actualDay(form.date, true).slice(5)}
        </label>
      )}
      {overnight?.uncertain && (
        <button
          className="mark-blank"
          type="button"
          onClick={() => update(valueFor("overnight", "", values))}
        >
          確認當日
        </button>
      )}
    </fieldset>
  );
}
type RowProps = {
  index: number;
  fields: Field[];
  form: PaperForm;
  draft: ReviewRow;
  active: boolean;
  issue?: string;
  focus: () => void;
  update: (next: ReviewRow) => void;
};
export function Row({ index, fields, form, draft, issue, active, focus, update }: RowProps) {
  const [note, show] = useState(!!draft.note);
  const row = form.rows[index];
  const prefix = "第 " + (index + 1) + " 列 " + row.pond + (row.tag ? " " + row.tag : "");
  const locked = !!row.entryId;
  const RowKey = locked ? "div" : "label";
  const mismatch = locked && differs(row, draft.values, fields);
  const checked = (checked: boolean) => update({ ...draft, chosen: checked });
  return (
    <div
      className="review-line"
      data-row={index}
      data-active={active || undefined}
      data-locked={locked || undefined}
      onFocus={focus}
      onPointerEnter={(event) => {
        if (
          event.pointerType === "mouse" &&
          !event.currentTarget.parentElement?.contains(document.activeElement)
        )
          focus();
      }}
    >
      <div className="review-cells">
        <RowKey className="row-key">
          {locked ? (
            <Check size={15} aria-label="已入帳" />
          ) : (
            <SpringCheck
              checked={draft.chosen}
              aria-label={"選取" + prefix}
              onChange={(e) => checked(e.target.checked)}
            />
          )}
          <span>
            <b>
              <PondCode site={form.site} code={row.pond} />
            </b>
            {row.tag && <small>{row.tag}</small>}
          </span>
        </RowKey>
        {fields.map((field) =>
          locked ? (
            <div key={field.key} className="stored-value">
              <span>{field.label}</span>
              {field.type === "mark"
                ? (field.choices.find((c) => c.value === entryValue(row, field.key))?.label ?? "—")
                : entryValue(row, field.key) || "—"}
            </div>
          ) : (
            <FieldInput
              key={field.key}
              field={field}
              values={draft.values}
              prefix={prefix}
              change={(k, v) =>
                update({ ...draft, chosen: true, values: valueFor(k, v, draft.values) })
              }
            />
          ),
        )}
        {locked ? (
          <span className="locked-post">已入帳</span>
        ) : (
          <button
            type="button"
            className="paper-note"
            data-note={!!draft.note || undefined}
            aria-label={prefix + " 備註"}
            aria-expanded={note}
            onClick={() => show(!note)}
          >
            <MessageSquareText size={15} />
          </button>
        )}
      </div>
      <Reveal open={note && !locked}>
        <input
          type="text"
          maxLength={1000}
          className="paper-comment"
          placeholder="原紙上的文字、符號或補充說明"
          aria-label={prefix + " 原紙備註"}
          value={draft.note}
          onChange={(e) => update({ ...draft, chosen: true, note: e.target.value })}
        />
      </Reveal>
      {locked && row.reading?.note && <p className="fine">{row.reading.note}</p>}
      {(issue || mismatch) && (
        <p className="reading-error">
          <TriangleAlert size={13} />
          {issue || "掃描值與已入帳資料不同，保留原登記，請查閱紀錄。"}
        </p>
      )}
    </div>
  );
}
