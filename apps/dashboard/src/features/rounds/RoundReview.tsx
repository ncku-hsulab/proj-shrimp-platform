import { PondCode } from "@/components/PondCode";
import { useEffect, useRef } from "react";
import { Pencil } from "lucide-react";
import { SpringCheck, SwipeRow } from "@ui";
import type { Event } from "@/api/types";
import { waterKinds } from "@/lib/farm";
import { shortDate } from "@/lib/time";
import { modeLabels, type Cell } from "./draft";
import { ExistingEntries, ReferenceStatus } from "./ExistingEntries";
import type { RoundLookups } from "./useRoundReferences";
import type { DayReview } from "./references";
import "./round-review.css";

type Props = {
  review: DayReview;
  pending: boolean;
  problem: string;
  referenceStatus: RoundLookups["status"];
  confirm: (code: string, checked: boolean) => void;
  inspect: (event: Event) => void;
  edit: (code: string, key?: Cell) => void;
  remove: (code: string) => void;
};

export function RoundReview({
  review,
  pending,
  problem,
  referenceStatus,
  confirm,
  inspect,
  edit,
  remove,
}: Props) {
  const { draft, mode } = review;
  const water = mode === "water";
  const problems = review.rows.filter((row) => row.problem);
  const reviewHead = useRef<HTMLHeadingElement>(null);
  const errorBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    reviewHead.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (problem) errorBox.current?.focus();
  }, [problem]);
  return (
    <>
      <h3 tabIndex={-1} ref={reviewHead}>
        {water ? waterKinds[draft.kind] : ""}
        {modeLabels[mode]} · {review.rows.length} 池
      </h3>
      <p className="rounds-time">{draft.when.replace("T", " ")}（台北）</p>
      {!pending && <ReferenceStatus state={referenceStatus} />}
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
      {problems.length > 0 && (
        <p className="error" role="alert">
          有 {problems.length} 池需修正，請先核對 {problems[0].code}。
        </p>
      )}
      <ul className="rounds-review">
        {review.rows.map((row) => {
          const { existing, repeatConfirmed } = row;
          const { values, sampleAt, entry } = draft.rows[row.code];
          const editRow = () => {
            if (row.locked || pending) return;
            edit(row.code, row.problem ? row.problem.cell : (Object.keys(values)[0] as Cell));
          };
          return (
            <li key={row.code}>
              <SwipeRow
                className="rounds-review-content"
                action={
                  <>
                    <Pencil size={15} />
                    修改
                  </>
                }
                onAction={editRow}
                disabled={pending || row.locked}
              >
                <strong>
                  <PondCode site={entry.site} code={row.code} />
                </strong>
                <div>
                  {row.summary}
                  {sampleAt && (
                    <small className="rounds-source">料號沿用 {shortDate(sampleAt)} 秤重紀錄</small>
                  )}
                  {!pending && existing && existing.count > 0 && (
                    <>
                      <details className="rounds-recheck">
                        <summary>
                          當日{water ? waterKinds[draft.kind] : "投餵"}已登 {existing.count} 筆 ·
                          核對原單
                        </summary>
                        <ExistingEntries existing={existing} inspect={inspect} />
                      </details>
                      {repeatConfirmed !== undefined && (
                        <SpringCheck
                          className="rounds-confirm"
                          checked={repeatConfirmed}
                          onChange={(e) => confirm(row.code, e.target.checked)}
                        >
                          {row.code} 另記一筆{waterKinds[draft.kind]}量測
                        </SpringCheck>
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
                    onClick={() => remove(row.code)}
                  >
                    清除此列
                  </button>
                ) : (
                  <button
                    type="button"
                    className="inline-link"
                    aria-label={"修改 " + row.code}
                    disabled={pending}
                    onClick={editRow}
                  >
                    修改
                  </button>
                )}
              </SwipeRow>
            </li>
          );
        })}
      </ul>
      <p className="fine">
        {review.unconfirmed
          ? "補資料請更正人工原單，感測紀錄僅供查閱。若為另一次量測，請勾選「另記一筆」。"
          : "只送出以上紀錄。任一池有誤，整批不寫入。"}
      </p>
    </>
  );
}
