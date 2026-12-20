import { useId, useRef, useState } from "react";
import {
  Bubbles,
  Check,
  FlaskConical,
  PencilLine,
  TestTubeDiagonal,
  Thermometer,
  Waves,
} from "lucide-react";
import { Disclosure, Selector, ScrubField } from "@ui";
import { advanceField } from "./advance";
import { waterKinds } from "@/lib/farm";
import { Input, type InputProps } from "./Inputs";
import { phMode, readings } from "./waterReadings";
import "./water.css";

const main = [
  { name: "temperature", Icon: Thermometer, unit: "°C", increment: 0.1 },
  { name: "ph", Icon: TestTubeDiagonal, unit: "pH", increment: 0.01 },
  { name: "oxygen", Icon: Bubbles, unit: "mg/L", increment: 0.1 },
  { name: "salinity", Icon: Waves, unit: "ppt", increment: 0.1 },
] as const;
const more = Object.entries(readings).filter(
  ([n]) => n !== "phMin" && n !== "phMax" && !main.some((f) => n === f.name),
);

type ReadingName = (typeof main)[number]["name"] | "phMin" | "phMax";

function MainReadings({ fields, set }: InputProps) {
  const range = phMode(fields) === "range";
  const hasRange = !!(fields.phMin || fields.phMax);
  const reversed =
    range && fields.phMin && fields.phMax && Number(fields.phMin) > Number(fields.phMax);
  function reading(name: ReadingName, step: number, unit: string, placeholder = "—") {
    return (
      <ScrubField
        name={name}
        aria-label={readings[name]}
        unit={unit}
        requireReading
        step={step}
        accelerate={false}
        enterKeyHint="next"
        onKeyDown={advanceField}
        max={name === "temperature" ? 60 : name.startsWith("ph") ? 14 : undefined}
        required={
          name === "phMin" || name === "phMax" ? !!fields.ph || hasRange : name === "ph" && hasRange
        }
        placeholder={placeholder}
        value={fields[name] ?? ""}
        onValueChange={(v) => set(name, v)}
      />
    );
  }
  return (
    <div className="span field-list water-primary" data-entry-series="">
      {main.map(({ name, Icon, increment, unit }) =>
        name !== "ph" ? (
          <label key={name} className="field">
            <span className="field-caption">
              <Icon size={18} aria-hidden />
              {readings[name]}
            </span>
            {reading(name, increment, unit)}
          </label>
        ) : (
          <div key={name} className="field ph-reading">
            <Selector
              className="ph-mode"
              aria-label="pH 記錄方式"
              value={range ? "range" : "single"}
              onValueChange={(v) => set("phMode", v)}
              icon={() => <Icon size={18} aria-hidden />}
            >
              <option value="single">酸鹼值 pH</option>
              <option value="range">pH 範圍</option>
            </Selector>
            <div key={String(range)} className="ph-inputs">
              {range ? (
                <>
                  {reading("phMin", increment, unit, "下限")}
                  <span aria-hidden>–</span>
                  {reading("phMax", increment, unit, "上限")}
                </>
              ) : (
                reading("ph", increment, unit)
              )}
            </div>
          </div>
        ),
      )}
      {reversed && (
        <p className="water-problem span" role="alert">
          pH 下限不能高於上限
        </p>
      )}
    </div>
  );
}

// Shortcuts are optional descriptions, never a reading or a quality grade.
const swatches = [
  ["透明", "#b8d5e2"],
  ["淡茶色", "#d3a66c"],
  ["茶褐色", "#85523b"],
  ["淡綠色", "#9fc798"],
  ["深綠色", "#417467"],
];

function WaterColor({ value, apply }: { value: string; apply: (v: string) => void }) {
  const id = useId();
  const custom = !!value && !swatches.some(([label]) => label === value);
  const [editing, type] = useState(custom);
  const field = useRef<HTMLInputElement>(null);
  return (
    <div className="water-color span">
      <div className="water-color-head">
        <label htmlFor={id}>水色</label>
        <input
          type="text"
          id={id}
          name="color"
          aria-label="水色"
          ref={field}
          placeholder="自訂水色"
          maxLength={80}
          value={value}
          hidden={!editing && !custom}
          inert={!editing && !custom}
          onChange={(e) => apply(e.target.value)}
        />
        <button
          type="button"
          aria-expanded={editing || custom}
          aria-controls={id}
          onClick={() => {
            if (!editing && !custom) {
              type(true);
              requestAnimationFrame(() => {
                field.current?.focus();
                field.current?.select();
              });
            } else {
              type(false);
              if (custom) apply("");
            }
          }}
        >
          {!editing && !custom && <PencilLine size={14} aria-hidden />}
          {editing || custom ? (custom ? "清除" : "收合") : "自訂"}
        </button>
      </div>
      <fieldset aria-label="水色">
        {swatches.map(([text, color]) => (
          <button
            type="button"
            key={text}
            aria-pressed={value === text}
            onClick={() => {
              type(false);
              apply(value === text ? "" : text);
            }}
          >
            <i aria-hidden style={{ background: color }}>
              {value === text && <Check size={13} strokeWidth={3} />}
            </i>
            {text}
          </button>
        ))}
      </fieldset>
    </div>
  );
}

export function Water({ fields, set }: InputProps) {
  const extra = more.filter(([name]) => !!fields[name]);
  return (
    <>
      <Selector
        aria-label="量測類別"
        className="water-kind"
        value={fields.kind}
        onValueChange={(kind) => set("kind", kind)}
        name="kind"
        required
      >
        {Object.entries(waterKinds).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </Selector>
      <MainReadings fields={fields} set={set} />
      <WaterColor value={fields.color ?? ""} apply={(v) => set("color", v)} />
      <Disclosure
        className="span water-more"
        label="其他檢測"
        icon={<FlaskConical size={16} aria-hidden />}
        initial={!!extra.length}
        summary={extra.length ? extra.length + " 項" : undefined}
      >
        <div className="field-list">
          {more.map(([key, name]) => (
            <Input
              key={key}
              fields={fields}
              set={set}
              name={key}
              label={name}
              type="decimal"
              placeholder="—"
            />
          ))}
        </div>
      </Disclosure>
    </>
  );
}
