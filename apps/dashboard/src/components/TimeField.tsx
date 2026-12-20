import { useEffect, useId, useReducer, useState } from "react";
import { Clock3 } from "lucide-react";
import { DatePicker, FormValue, Button, ClockReel, Dialog, Field } from "@ui";
import { localSecond, timestamp, today } from "@/lib/time";
import "./time-field.css";

interface TimeProps {
  title: string;
  value: string;
  onChange: (v: string) => void;
  min?: string;
  seconds?: boolean;
  // A meal belongs to a chosen work day. Choosing the next day is a
  // separate decision, even when the clock rolls from 23 to 00.
  fixedDay?: string;
}

function calendarLabel(iso: string) {
  if (!iso) return "選擇日期";
  const date = new Date(iso);
  return (
    date.getUTCFullYear() +
    " 年 " +
    (date.getUTCMonth() + 1) +
    " 月 " +
    date.getUTCDate() +
    " 日  週" +
    "日一二三四五六"[date.getUTCDay()]
  );
}

// A work-day or overnight change can make a previously valid hour future.
// Recheck when that instant arrives, even if nobody touches the form.
function useFutureTime(instant: string) {
  const future = instant > localSecond();
  const [, refresh] = useReducer((revision: number) => revision + 1, 0);
  useEffect(() => {
    if (!future) return;
    const delay = Date.parse(timestamp(instant)) - Date.now();
    if (!Number.isFinite(delay)) return;
    const timer = setTimeout(refresh, Math.max(0, Math.min(delay, 86400000)) + 30);
    return () => clearTimeout(timer);
  });
  return future;
}

function TimePanel({
  value,
  fixedDay,
  seconds,
  min,
  onChange,
  action,
}: Omit<TimeProps, "title"> & { action: string }) {
  const [day, setDay] = useState(fixedDay ?? (value.slice(0, 10) || today()));
  const [time, setTime] = useState(() =>
    ((fixedDay ? value : value.slice(11)) || "00:00").padEnd(8, ":00").slice(0, seconds ? 8 : 5),
  );
  const full = day + "T" + time;
  const earliest = min?.length === 16 ? min + ":00" : min;
  const precise = seconds ? full : full + ":00";
  const future = useFutureTime(day ? precise : "");
  const error = !day
    ? "請選擇日期"
    : future
      ? "不能晚於現在"
      : earliest && precise < earliest
        ? "最早可選 " + earliest.replace("T", " ")
        : "";
  function now() {
    const at = localSecond();
    if (!fixedDay) setDay(at.slice(0, 10));
    setTime(at.slice(11, seconds ? 19 : 16));
  }
  return (
    <div className="time-panel">
      <div className="time-calendar">
        {fixedDay ? (
          <span>{calendarLabel(day)}</span>
        ) : (
          <DatePicker
            aria-label="日期（台北）"
            min={min?.slice(0, 10)}
            max={today()}
            value={day}
            showWeekday
            clearable={false}
            onValueChange={setDay}
          />
        )}
        <span>台北時間</span>
      </div>
      <ClockReel value={time} onChange={setTime} />
      <div className="time-actions">
        {(!fixedDay || fixedDay === today()) && (
          <Button variant="ghost" onClick={now}>
            現在
          </Button>
        )}
        <output className="time-error">{error}</output>
        <Button
          variant="primary"
          disabled={!!error}
          onClick={() => onChange(fixedDay ? time : full)}
        >
          {action}
        </Button>
      </div>
    </div>
  );
}

export function TimeSheet({
  open,
  onOpenChange,
  onChange,
  title,
  action = "完成",
  ...props
}: TimeProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  action?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title}>
      <TimePanel
        {...props}
        action={action}
        onChange={(v) => {
          onChange(v);
          onOpenChange(false);
        }}
      />
    </Dialog>
  );
}

export function TimeField({
  className,
  name,
  invalidHint,
  inline,
  ...props
}: TimeProps & {
  className?: string;
  name?: string;
  invalidHint?: string;
  inline?: boolean;
}) {
  const { title, value, min, fixedDay } = props;
  const [open, edit] = useState(false);
  const id = useId();
  const label = title + "（台北）" + (fixedDay ? " · " + fixedDay : "");
  const stamp = fixedDay ? fixedDay + "T" + value : value;
  const full = stamp.length === 16 ? stamp + ":00" : stamp;
  const future = useFutureTime(value ? full : "");
  const invalid = future
    ? "不能晚於現在"
    : value && min && full < min
      ? "請確認作業時間"
      : undefined;
  const error = invalidHint ? undefined : invalid;
  const day = fixedDay || value.slice(0, 10);
  return (
    <>
      <Field label={label} required className={(className ?? "") + (inline ? " time-inline" : "")}>
        <button
          type="button"
          className="time-trigger"
          data-name={name}
          data-value={value}
          aria-haspopup="dialog"
          aria-expanded={open}
          data-invalid={invalid || invalidHint ? true : undefined}
          aria-describedby={invalidHint ?? (error ? id + "-error" : undefined)}
          aria-labelledby={id}
          onClick={() => edit(true)}
        >
          <span id={id}>
            <span className="sr-only">{inline ? title + "（台北）" : label} </span>
            {inline ? (
              <span>{day === today() ? "今天" : day.replaceAll("-", "/")}</span>
            ) : (
              !fixedDay && value && <span>{value.slice(0, 10).replaceAll("-", "/")}</span>
            )}
            <span>{(fixedDay ? value : value.slice(11)) || "選擇時間"}</span>
          </span>
          <Clock3 size={17} aria-hidden />
        </button>
        {error && (
          <small role="alert" id={id + "-error"} className="error">
            {error}
          </small>
        )}
      </Field>
      <FormValue
        name={name}
        value={value}
        required
        reveal={() => {
          if (invalidHint)
            document.getElementById(invalidHint)?.scrollIntoView({ block: "nearest" });
          else edit(true);
        }}
        invalid={invalid}
      />
      <TimeSheet {...props} open={open} onOpenChange={edit} />
    </>
  );
}
