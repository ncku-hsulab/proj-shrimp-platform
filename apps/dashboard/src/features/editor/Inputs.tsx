import { DatePicker, Field, ScrubField, Segments, Selector } from "@ui";
import { advanceField } from "./advance";
import type { Fields } from "./draft";

export type InputProps = { fields: Fields; set: (key: string, value: string) => void };
type Common = InputProps & {
  name: string;
  label: string;
  icon?: React.ReactNode;
  required?: boolean;
  hint?: string;
  className?: string;
  disabled?: boolean;
};
export function Input({
  fields,
  set,
  name,
  label,
  icon,
  hint,
  className,
  required,
  disabled,
  type = "text",
  max,
  min = 0,
  step,
  adjust,
  requireReading,
  placeholder,
}: {
  type?: "text" | "date" | "decimal" | "int" | "textarea";
  min?: number;
  max?: number;
  step?: number;
  adjust?: { unit: string; increment?: number };
  requireReading?: boolean;
  placeholder?: string;
} & Common) {
  const number = type === "int" || type === "decimal";
  const bindings = {
    name,
    required,
    disabled,
    placeholder,
    value: fields[name] ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      set(name, e.target.value),
  };
  return (
    <Field label={label} icon={icon} required={required} hint={hint} className={className}>
      {type === "date" ? (
        <DatePicker
          name={name}
          value={bindings.value}
          disabled={disabled}
          required={required}
          onValueChange={(next) => set(name, next)}
        />
      ) : number && adjust ? (
        <ScrubField
          requireReading={requireReading}
          name={name}
          value={bindings.value}
          required={required}
          disabled={disabled}
          min={min}
          max={max}
          step={adjust.increment ?? 1}
          unit={adjust.unit}
          placeholder={placeholder}
          integer={type === "int"}
          compact
          enterKeyHint="next"
          onKeyDown={advanceField}
          onValueChange={(v) => set(name, v)}
        />
      ) : type === "textarea" ? (
        <textarea {...bindings} />
      ) : (
        <input
          {...bindings}
          type={number ? "number" : type}
          min={number ? min : undefined}
          max={number ? max : undefined}
          step={number ? (type === "int" ? 1 : (step ?? "any")) : undefined}
          enterKeyHint={number ? "next" : undefined}
          onKeyDown={number ? advanceField : undefined}
          inputMode={number ? (type === "int" ? "numeric" : "decimal") : undefined}
        />
      )}
    </Field>
  );
}
export function Pick({
  fields,
  set,
  name,
  label,
  options,
  required,
  hint,
  className,
  disabled,
}: Common & { options: Record<string, string> }) {
  return (
    <Field label={label} hint={hint} required={required} className={className}>
      <Selector
        value={fields[name] ?? ""}
        onValueChange={(nextChoice) => set(name, nextChoice)}
        name={name}
        required={required}
        disabled={disabled}
      >
        {Object.entries(options).map(([key, l]) => (
          <option key={key} value={key}>
            {l}
          </option>
        ))}
      </Selector>
    </Field>
  );
}
export function QuickPick({
  name,
  label,
  options,
  fields,
  set,
  stacked,
  icons = {},
}: Omit<Common, "disabled" | "required"> & {
  options: Record<string, string>;
  stacked?: boolean;
  icons?: Record<string, React.ReactNode>;
}) {
  return (
    <div className="quick-pick span" data-stacked={stacked || undefined}>
      <span>{label}</span>
      <Segments
        name={label}
        value={fields[name] ?? ""}
        choose={(v) => set(name, v)}
        items={Object.entries(options).map(([value, text]) => ({
          value,
          label: (
            <>
              {icons[value]}
              {text}
            </>
          ),
        }))}
      />
      <input type="hidden" name={name} value={fields[name] ?? ""} />
    </div>
  );
}
