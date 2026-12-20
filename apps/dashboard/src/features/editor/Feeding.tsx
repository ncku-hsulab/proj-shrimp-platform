import { useLayoutEffect, useRef, useState } from "react";
import { Plus, Trash2, Scale, Waves } from "lucide-react";
import {
  revealSection,
  useDraftRows,
  Button,
  Disclosure,
  Segments,
  AutoHeight,
  SpringCheck,
} from "@ui";
import { Input } from "./Inputs";
import { emptyFeed, type DraftProps, type Fields } from "./draft";
import { Portion } from "./Portion";
import { StepNumber } from "./Quantity";
import { hasAmounts, quantityStep } from "./quantity";
import "./feeding.css";

export function Feeding({ draft, request, change }: DraftProps) {
  const { lines, values } = draft;
  const { pond, event } = request;
  const removed = useDraftRows(lines, (next) => change("lines", next));
  const byMeal = pond.site === "annan";
  const stopped = values.stopped === "true";
  const portions = useRef<HTMLDivElement>(null);
  const added = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (!added.current || !portions.current) return;
    const target = portions.current.querySelector<HTMLElement>(
      '[data-portion="' + CSS.escape(added.current) + '"]',
    );
    if (!target) return;
    added.current = undefined;
    target
      .querySelector<HTMLElement>(".material-key, .choice-trigger")
      ?.focus({ preventScroll: true });
    return revealSection(target, { below: 64 });
  }, [lines.length]);
  const [showPlan, plan] = useState(false);
  const details =
    showPlan || !stopped || lines.length > 1 || lines.some((row) => row.code || hasAmounts(row));
  const update = (changes: Fields) => change("values", { ...values, ...changes });
  const conflict =
    stopped &&
    lines.some((l) => Number(l.offered) > 0 || Number(l.residual) > 0 || l.residualSeen === "true");
  return (
    <div className="feeding span">
      <div className="meal-plan">
        {byMeal ? (
          <StepNumber
            compact
            name="meal"
            label="餐次"
            minimum={1}
            value={values.meal}
            required
            change={(v) => update({ meal: v })}
          />
        ) : (
          <strong>每日總量</strong>
        )}
        <SpringCheck
          className="pause-feed"
          tone="amber"
          checked={stopped}
          aria-label={byMeal ? "確認此餐停餌" : "確認本日停餌"}
          onChange={(e) => {
            plan(false);
            update({ stopped: String(e.target.checked) });
          }}
        >
          停餌
        </SpringCheck>
      </div>
      {conflict && (
        <p className="warning" role="alert">
          停餌時，實投量和殘餌須留空或填零。
        </p>
      )}
      <AutoHeight>
        {details ? (
          <div className="feed-portions" ref={portions}>
            {lines.map((row, i) => {
              const edit = (patch: Fields) =>
                change(
                  "lines",
                  lines.map((r, j) => (i === j ? { ...r, ...patch } : r)),
                );
              const seen = byMeal || !!(row.residual || row.residualSeen);
              return (
                <section
                  className="feed-portion"
                  data-portion={row.localKey}
                  key={row.localKey ?? "original-" + i}
                  aria-label={"餌料 " + (i + 1)}
                >
                  <div className="portion-title">
                    <h3>{lines.length > 1 ? "餌料 " + (i + 1) : "餌料"}</h3>
                    {row.sampleAt && (
                      <span>
                        <Scale size={15} aria-hidden />
                        沿用 {row.sampleAt.slice(5, 10).replace("-", "/")} 秤重料號
                      </span>
                    )}
                    {lines.length > 1 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="icon-btn"
                        aria-label={"移除餌料 " + (i + 1)}
                        onClick={() =>
                          removed.remove(i, row.code ? " " + row.code : "餌料 " + (i + 1))
                        }
                      >
                        <Trash2 size={16} />
                      </Button>
                    )}
                  </div>
                  <Portion
                    site={pond.site}
                    historical={!!event}
                    row={row}
                    edit={edit}
                    stopped={stopped}
                    exclude={lines
                      .filter((_, j) => i !== j)
                      .map((r) => r.code)
                      .filter(Boolean)}
                  />
                  <FeedObservations row={row} edit={edit} seen={seen} />
                </section>
              );
            })}
            {removed.restore}
            <div className="meal-tools">
              <Button
                variant="ghost"
                size="sm"
                disabled={lines.length >= 100}
                onClick={() => {
                  added.current = crypto.randomUUID();
                  change("lines", [...lines, { ...emptyFeed(), localKey: added.current }]);
                }}
              >
                <Plus size={16} />
                加入混料
              </Button>
            </div>
          </div>
        ) : (
          <button className="pause-plan" type="button" onClick={() => plan(true)}>
            <Plus size={16} />
            保留原訂餌料
          </button>
        )}
      </AutoHeight>
    </div>
  );
}

function FeedObservations({
  row,
  edit,
  seen,
}: {
  row: Fields;
  edit: (changes: Fields) => void;
  seen: boolean;
}) {
  const status =
    row.residualSeen === "true" ? "有殘餌" : row.residualSeen === "false" ? "無殘餌" : "";
  const adjust = { unit: row.unit, increment: quantityStep(row.unit) };
  const note = [
    row.planned && "原訂 " + row.planned + " " + row.unit,
    row.residual && "回秤 " + row.residual + " " + row.unit,
    status,
  ]
    .filter(Boolean)
    .join(" · ");
  const controls = { fields: row, set: (k: string, v: string) => edit({ [k]: v }) };
  return (
    <Disclosure label={seen ? "原訂量與殘餌" : "原訂量"} summary={note} initial={!!note}>
      <div className="form-grid">
        <Input
          {...controls}
          name="planned"
          adjust={adjust}
          label={"原訂量 " + row.unit}
          type="decimal"
        />
        {seen && (
          <>
            <Input
              {...controls}
              name="residual"
              adjust={adjust}
              label={"殘餌回秤 " + row.unit}
              type="decimal"
            />
            <div className="residual-seen span">
              <span>
                <Waves size={16} aria-hidden />
                目視殘餌
              </span>
              <Segments
                name="目視殘餌"
                value={row.residualSeen ?? ""}
                choose={(v) => edit({ residualSeen: v })}
                items={[
                  { value: "", label: "未觀察" },
                  { value: "true", label: "有" },
                  { value: "false", label: "無" },
                ]}
              />
            </div>
          </>
        )}
      </div>
    </Disclosure>
  );
}
