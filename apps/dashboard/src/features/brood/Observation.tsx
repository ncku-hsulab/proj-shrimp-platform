import { TimeField } from "@/components/TimeField";
import { useState } from "react";
import { Scale, Pencil, CircleOff } from "lucide-react";
import { Field, Reveal, ScrubField } from "@ui";
import type { Draft } from "./draft";
import type { Profile } from "./records";
import "./observation.css";

type Props = { d: Draft; update: (patch: Partial<Draft>) => void; profile?: Profile };
// Common increments in the Annan sheets. Not thresholds for reproduction.
const readings = Array.from({ length: 9 }, (_, i) => String(i / 2));
type Mode = "other" | "missed" | "scale";

function Ovary({ d, update, profile }: Props) {
  const [mode, setMode] = useState<Mode>(
    d.stageNotMeasured
      ? "missed"
      : d.ovaryStage && !readings.includes(d.ovaryStage)
        ? "other"
        : "scale",
  );
  const prior = profile?.observations.find(
    (r) => r.ovaryStage !== undefined && r.at.slice(0, 16) <= d.at,
  );
  const choose = (value: string, mode: Mode) => {
    setMode(mode);
    update({ ovaryStage: value, stageNotMeasured: mode === "missed" ? d.stageNotMeasured : "" });
  };
  return (
    <div className="ovary">
      <div className="reading-caption">
        <strong>卵巢階段</strong>
        {prior && (
          <small>
            {prior.at.slice(5, 10)} 實測 {prior.ovaryStage}
          </small>
        )}
      </div>
      <fieldset className="ovary-grid" aria-label="卵巢階段">
        {readings.map((n, i) => (
          <button
            key={n}
            type="button"
            aria-label={"階段 " + n}
            aria-pressed={mode === "scale" && d.ovaryStage === n}
            onClick={() => choose(d.ovaryStage === n ? "" : n, "scale")}
          >
            <span aria-hidden="true" className="ovary-ticks">
              {readings.slice(1).map((k, j) => (
                <i key={k} data-filled={j < i || undefined} />
              ))}
            </span>
            {n}
          </button>
        ))}
      </fieldset>
      <div className="ovary-alternate">
        <button
          type="button"
          aria-pressed={mode === "missed"}
          onClick={() => choose("", mode === "missed" ? "scale" : "missed")}
        >
          <CircleOff size={15} />
          未測
        </button>
        <button
          type="button"
          aria-pressed={mode === "other"}
          onClick={() => choose("", mode === "other" ? "scale" : "other")}
        >
          <Pencil size={15} />
          其他數值
        </button>
      </div>
      <Reveal open={mode === "other"}>
        <Field label="其他卵巢階段">
          <input
            type="number"
            inputMode="decimal"
            step="any"
            min="0"
            value={d.ovaryStage}
            onChange={(e) => update({ ovaryStage: e.target.value })}
          />
        </Field>
      </Reveal>
      <Reveal open={mode === "missed"}>
        <Field label="階段未測原因">
          <input
            maxLength={240}
            placeholder="例如目視不清"
            value={d.stageNotMeasured}
            onChange={(e) => update({ stageNotMeasured: e.target.value })}
          />
        </Field>
      </Reveal>
      <output>
        {mode === "missed"
          ? "填寫原因後會保留上次實測值。"
          : d.ovaryStage === "0"
            ? "實測為 0，會記入歷程。"
            : d.ovaryStage
              ? prior?.ovaryStage !== undefined
                ? "上次 " +
                  prior.ovaryStage +
                  " → 本次 " +
                  d.ovaryStage +
                  "（" +
                  (Number(d.ovaryStage) > prior.ovaryStage ? "+" : "") +
                  Number((Number(d.ovaryStage) - prior.ovaryStage).toFixed(4)) +
                  "）"
                : "本次實測階段 " + d.ovaryStage
              : "每格 0.5。實測為零請選 0，未觀測請選未測。"}
      </output>
    </div>
  );
}

export function Observation(props: Props) {
  const { d, profile, update } = props;
  const prior = profile?.observations.find(
    (r) => r.weightG !== undefined && r.at.slice(0, 16) <= d.at,
  );
  const change =
    prior?.weightG !== undefined && d.weightG ? Number(d.weightG) - prior.weightG : undefined;
  const female = d.sex === "F";
  return (
    <div className="span brood-reading" data-pair={female}>
      <div className="brood-weigh">
        <TimeField title="作業時間" value={d.at} onChange={(at) => update({ at })} />
        <div className="reading-caption">
          <Scale size={23} />
          {prior && (
            <small>
              {prior.at.slice(5, 10)} 實測 {prior.weightG} g
            </small>
          )}
        </div>
        <Field label="個體體重（g）">
          <ScrubField
            requireReading
            step={0.1}
            min={0}
            unit="g"
            placeholder="—"
            value={d.weightG}
            onValueChange={(weightG) => update({ weightG })}
          />
        </Field>
        <p>
          {change !== undefined
            ? "較上次 " + (change > 0 ? "+" : "") + Number(change.toFixed(5)) + " g"
            : "輸入秤重值後可左右滑動微調。"}
        </p>
      </div>
      {female && <Ovary {...props} />}
    </div>
  );
}
