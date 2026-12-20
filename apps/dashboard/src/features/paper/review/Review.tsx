import { useState, useRef, type CSSProperties } from "react";
import {
  ArrowUpRight,
  Check,
  CheckCheck,
  ChevronRight,
  FileCheck2,
  ShieldCheck,
} from "lucide-react";
import { SlideCommit, SpringCheck, Button } from "@ui";
import { useApp } from "@/app/context";
import { useJump } from "@/hooks/useJump";
import type { Intake } from "../useIntake";
import { serial, titles, completed, contextLine } from "../common";
import { layout } from "../form/layout";
import { Original } from "./Original";
import { Clock, Row } from "./Fields";
import { review, uncertain, type Page } from "./reading";
import "./review.css";

export function Review({ page, intake }: { page: Page; intake: Intake }) {
  const { board } = useApp();
  const { state, edit, submit, reload } = intake;
  const { draft, form, scan, posted } = page;
  const [focus, choose] = useState(-1);
  const view = useRef<HTMLDivElement>(null);
  const jump = useJump();

  const complete = completed(form);
  const done = complete === form.rows.length;
  const inputs = layout(form.kind).rows[0].fields;
  const result = review(form, draft, board.ponds);
  const matched = scan?.rows.reduce(
    (count, row) =>
      count + Object.values(row).filter((input) => input.value && !input.uncertain).length,
    0,
  );
  const unresolved = draft.rows.findIndex(
    (row, i) => !form.rows[i].entryId && uncertain(row.values),
  );
  const countPending = draft.rows.reduce(
    (count, row, i) =>
      form.rows[i].entryId
        ? count
        : count + Object.values(row.values).filter((input) => input.uncertain).length,
    0,
  );
  const next = state.pages.find(
    (p) => p.key !== page.key && completed(p.form) < p.form.rows.length,
  );
  function focusSource(i: number) {
    choose(i);
    const target = view.current?.querySelector<HTMLElement>(
      i === -1 ? ".paper-clock" : `[data-row="${i}"]`,
    );
    target?.scrollIntoView({
      block: "nearest",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
    const field =
      target?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      target?.querySelector<HTMLElement>('input[type="text"]:not([hidden]),.choice-trigger');
    field?.focus({ preventScroll: true });
  }
  return (
    <div className="paper-review" data-scanned={!!scan || undefined}>
      {scan && <Original scan={scan} focus={focus} onFocus={focusSource} />}
      <div ref={view} className="review-body" data-kind={form.kind}>
        <header className="review-title">
          <div>
            <h2>
              {titles[form.kind]} <span>{serial(form.id)}</span>
            </h2>
            <p>{contextLine(form)}</p>
          </div>
          {!!complete && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => jump.records({ site: form.site, search: form.id })}
            >
              查紀錄
              <ArrowUpRight size={14} />
            </Button>
          )}
        </header>
        {posted && (
          <output className="reading-success">
            <CheckCheck size={16} />
            這次完成 {posted} 列，原單已入帳 {complete} / {form.rows.length} 列
          </output>
        )}
        {done && !posted && (
          <span className="reading-success">
            <FileCheck2 size={17} />
            此單已全部入帳，不會重複新增。
          </span>
        )}
        {!done && (
          <p className="review-explain">
            {scan ? (
              <>
                自動帶入 {matched} 欄
                {countPending > 0 && (
                  <button
                    type="button"
                    className="goto-uncertain"
                    onClick={() => focusSource(unresolved)}
                  >
                    {countPending} 格待核 <ChevronRight size={14} />
                  </button>
                )}
                <span className="review-tip">請核對時間與數值，備註手填。</span>
              </>
            ) : (
              "依原紙逐列輸入，有填值的列會自動選取。"
            )}
            {form.kind === "checklist" && "巡檢數字只記入池誌，死亡數不會直接扣帳。"}
          </p>
        )}
        <fieldset className="review-inputs" disabled={!!state.saving}>
          <legend className="sr-only">核對原紙讀值</legend>
          <Clock
            form={form}
            values={draft.time}
            focus={() => choose(-1)}
            update={(time) => edit({ ...draft, time, confirmed: false })}
          />
          {!done && result.timeError && <p className="reading-error">{result.timeError}</p>}
          <div
            className="review-values"
            style={{ "--field-count": inputs.length } as CSSProperties}
          >
            <div className="review-cells review-head" aria-hidden="true">
              <span>池號{form.kind === "weigh" && " · 眼標"}</span>
              {inputs.map((field) => (
                <span key={field.key}>
                  {field.label}
                  {field.type === "number" && field.unit && <small> {field.unit}</small>}
                </span>
              ))}
              <span>備註</span>
            </div>
            {draft.rows.map((row, index) => (
              <Row
                key={index}
                index={index}
                fields={inputs}
                form={form}
                draft={row}
                active={focus === index}
                issue={result.issues.get(index)}
                focus={() => choose(index)}
                update={(item) =>
                  edit({
                    ...draft,
                    confirmed: false,
                    rows: draft.rows.map((r, i) => (index === i ? item : r)),
                  })
                }
              />
            ))}
          </div>
        </fieldset>
        {!done ? (
          <div
            className="review-submit"
            data-blocked={
              ((!result.chosen || !!result.issues.size || !!result.timeError) &&
                !state.problem &&
                !result.changed) ||
              undefined
            }
          >
            {(state.problem || result.changed) && (
              <div className="warning" role="alert">
                {state.problem || "池況已更新，請核對最新資料。"}{" "}
                <Button
                  size="sm"
                  variant="ghost"
                  loading={state.saving === "reload"}
                  disabled={!!state.saving}
                  onClick={reload}
                >
                  取回原單核對
                </Button>
              </div>
            )}
            <div className="commit-line">
              <SpringCheck
                checked={draft.confirmed}
                disabled={
                  !!state.saving || !result.chosen || !!result.timeError || !!result.issues.size
                }
                onChange={(e) => edit({ ...draft, confirmed: e.target.checked })}
              >
                已核對原紙、時間及選取列
              </SpringCheck>
              {result.chosen > 1 ? (
                <SlideCommit
                  key={result.chosen}
                  label={"確認入帳 " + result.chosen + " 列"}
                  action="入帳"
                  loading={state.saving === "post"}
                  disabled={!!state.saving || !result.body}
                  onCommit={() => result.body && submit(result.body)}
                />
              ) : (
                <Button
                  variant="primary"
                  loading={state.saving === "post"}
                  disabled={!!state.saving || !result.body}
                  onClick={() => result.body && submit(result.body)}
                >
                  <Check size={16} />
                  確認入帳 {result.chosen} 列
                </Button>
              )}
            </div>
            {result.issues.size > 0 ? (
              <button
                className="reading-error"
                type="button"
                onClick={() => focusSource([...result.issues.keys()][0])}
              >
                有 {result.issues.size} 列需核對
                <ChevronRight size={15} />
              </button>
            ) : (
              !result.chosen && (
                <p className="review-explain">尚未選取任何列。未勾選的列會保留供後續補登。</p>
              )
            )}
          </div>
        ) : (
          <div className="commit-line">
            <span>
              <ShieldCheck size={15} /> 原登記已鎖定
            </span>
            {next && (
              <Button variant="primary" onClick={() => intake.select(next.key)}>
                核對下一張
                <ChevronRight size={16} />
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
