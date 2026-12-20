import { CalendarDays } from "lucide-react";
import { useContext, useId, useState } from "react";
import { FieldLabel } from "../Field";
import { FormValue, PickerLayer } from "./PickerLayer";
import { CalendarPanel } from "./CalendarPanel";
import { displayDate, fromInput, type Precision } from "./calendar";

type Props = {
  value: string;
  onValueChange: (v: string) => void;
  kind?: Precision;
  min?: string;
  max?: string;
  required?: boolean;
  "aria-label"?: string;
  name?: string;
  disabled?: boolean;
  clearable?: boolean;
  className?: string;
  showWeekday?: boolean;
  compact?: boolean;
};

export function DatePicker({
  value,
  onValueChange,
  kind = "date",
  min,
  max,
  required,
  name,
  disabled,
  clearable = !required,
  className = "",
  showWeekday,
  compact,
  "aria-label": label,
}: Props) {
  const month = kind === "month";
  const title = month ? "月份" : "日期";
  const field = useContext(FieldLabel);
  const description = useId();
  const [open, show] = useState(false);
  const [first, type] = useState("");
  const [attempted, attempt] = useState(false);
  const invalid = value
    ? !!((min && value < min) || (max && value > max) || !fromInput(value, kind))
    : !!(attempted && required);
  const text = value
    ? displayDate(value) +
      (showWeekday ? " 週" + "日一二三四五六"[new Date(value).getUTCDay()] : "")
    : "選擇" + title;
  return (
    <>
      <PickerLayer
        open={open}
        change={(next) => {
          if (next) type("");
          show(next);
        }}
        label={label || field || "選擇" + title}
        kind="calendar"
        trigger={
          <button
            type="button"
            data-kind={kind}
            data-name={name}
            data-value={value}
            disabled={disabled}
            className={"date-trigger " + className}
            aria-label={(label || field || title) + " " + text}
            data-invalid={invalid || undefined}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || /^\d$/.test(e.key)) {
                e.preventDefault();
                type(e.key === "ArrowDown" ? "" : e.key);
                show(true);
              }
            }}
          >
            <span id={description}>
              {compact && value ? (
                <>
                  <span className="date-long">{text.replaceAll(" ", "")}</span>
                  <span className="date-short">{value.replaceAll("-", "/")}</span>
                </>
              ) : (
                text
              )}
            </span>
            <CalendarDays size={17} aria-hidden />
          </button>
        }
      >
        <CalendarPanel
          kind={kind}
          value={value}
          min={min || (month ? "0001-01" : "0001-01-01")}
          max={max || (month ? "9999-12" : "9999-12-31")}
          clearable={clearable}
          first={first}
          choose={(next) => {
            onValueChange(next);
            show(false);
          }}
        />
      </PickerLayer>
      <FormValue
        name={name}
        disabled={disabled}
        value={value}
        required={required}
        invalid={invalid ? "請選擇有效" + title : undefined}
        reveal={() => {
          attempt(true);
          type("");
          show(true);
        }}
      />
    </>
  );
}
