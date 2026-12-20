import { advanceField } from "./advance";
import { useId } from "react";
import { Minus, Plus } from "lucide-react";
import { ScrubField, Selector, stepAmount } from "@ui";
import { quantityStep, availableUnits } from "./quantity";
import type { Fields } from "./draft";
import "./quantity.css";

export function StepNumber({
  name,
  label,
  value,
  change,
  minimum = 0,
  required,
  unit,
  compact = false,
  end,
}: {
  name: string;
  label: string;
  value: string;
  change: (v: string) => void;
  minimum?: number;
  required?: boolean;
  unit?: string;
  compact?: boolean;
  end?: React.ReactNode;
}) {
  const id = useId();
  const step = quantityStep(unit ?? "");
  const adjust = (direction: 1 | -1) => change(stepAmount(value, step, minimum, direction));
  return (
    <div className="step-number" data-small={compact || undefined}>
      <label htmlFor={id}>{label}</label>
      <div className="step-control">
        <button
          type="button"
          aria-label={"減少" + label}
          disabled={!value || Number(value) <= minimum}
          onClick={() => adjust(-1)}
        >
          <Minus size={17} />
        </button>
        <ScrubField
          id={id}
          name={name}
          min={minimum}
          step={step}
          unit={unit}
          integer={compact}
          accelerate={!compact}
          enterKeyHint="next"
          placeholder={compact ? "餐" : "輸入"}
          value={value}
          required={required}
          onKeyDown={advanceField}
          onValueChange={change}
        />
        {end}
        <button type="button" aria-label={"增加" + label} onClick={() => adjust(1)}>
          <Plus size={17} />
        </button>
      </div>
    </div>
  );
}

export function Amount({
  row,
  update,
  changeUnit,
  additive = false,
  dayTotal = false,
}: {
  row: Fields;
  update: (changes: Fields) => void;
  changeUnit: (unit: string) => void;
  additive?: boolean;
  dayTotal?: boolean;
}) {
  const units = availableUnits(row);
  const key = additive ? "amount" : "offered";
  return (
    <StepNumber
      name={key}
      label={additive ? "添加量" : dayTotal ? "當日實投量" : "實投量"}
      value={row[key] ?? ""}
      unit={row.unit}
      required={additive}
      change={(value) => update({ [key]: value })}
      end={
        units.length === 1 ? (
          <span className="fixed-unit">
            {units[0]}
            <input type="hidden" name="unit" value={units[0]} />
          </span>
        ) : (
          <Selector
            name="unit"
            aria-label="單位"
            value={row.unit}
            required
            onValueChange={changeUnit}
          >
            {units.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </Selector>
        )
      }
    />
  );
}
