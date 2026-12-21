import { useId, type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";
import { stepAmount } from "@ui";
import { advanceField } from "./advance";
import type { InputProps } from "./Inputs";
import "./tally.css";

// Counting at the pond: a full-size target on both sides of the number. Blank
// means not counted, so the left key offers an explicit zero until then.
export function Tally({
  fields,
  set,
  name,
  label,
  icon,
  unit = "隻",
  tone,
  large,
  aside,
}: InputProps & {
  name: string;
  label: string;
  icon?: ReactNode;
  unit?: string;
  tone?: "alert";
  large?: boolean;
  aside?: ReactNode;
}) {
  const id = useId();
  const value = fields[name] ?? "";
  const blank = !value.trim();
  return (
    <div className="tally" data-large={large || undefined} data-tone={tone} data-blank={blank}>
      <label htmlFor={id}>
        {icon}
        <span>{label}</span>
        {aside && <small>{aside}</small>}
      </label>
      <div className="tally-keys">
        <button
          type="button"
          aria-label={blank ? label + "記為 0" : "減少" + label}
          disabled={value === "0"}
          onClick={() => set(name, blank ? "0" : stepAmount(value, 1, 0, -1))}
        >
          {blank ? <b>記 0</b> : <Minus size={18} />}
        </button>
        <input
          id={id}
          name={name}
          type="number"
          inputMode="numeric"
          autoComplete="off"
          min={0}
          step={1}
          placeholder="—"
          enterKeyHint="next"
          aria-describedby={id + "-unit"}
          value={value}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            // Browsers step an empty number to 1. Keep blank until it is counted.
            if (blank && (e.key === "ArrowUp" || e.key === "ArrowDown")) e.preventDefault();
            else advanceField(e);
          }}
          onChange={(e) => set(name, e.target.value)}
        />
        <button
          type="button"
          aria-label={"增加" + label}
          onClick={() => set(name, blank ? "1" : stepAmount(value, 1, 0, 1))}
        >
          <Plus size={18} />
        </button>
        <span id={id + "-unit"} hidden>
          單位 {unit}，未計數請留空
        </span>
      </div>
    </div>
  );
}
