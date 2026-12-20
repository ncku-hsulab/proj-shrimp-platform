import { useEffect, useId, useState } from "react";
import { CalendarDays, ChevronDown, Clock3 } from "lucide-react";
import { Button, ClockReel, Dialog, Field } from "@ui";
import { useCompact } from "@/hooks/useCompact";
import { localInput, localSecond, timestamp, today } from "@/lib/time";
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
  const [clock, setClock] = useState(localSecond);
  const future = precise > clock;
  useEffect(() => {
    if (!future || !day) return;
    const delay = Date.parse(timestamp(precise)) - Date.now();
    const timer = setTimeout(
      () => setClock(localSecond()),
      Math.max(0, Math.min(delay, 86400000)) + 30,
    );
    return () => clearTimeout(timer);
  }, [day, future, precise, clock]);
  const error = !day
    ? "請選擇日期"
    : future
      ? "不能晚於現在"
      : earliest && precise < earliest
        ? "最早可選 " + earliest.replace("T", " ")
        : "";
  function now() {
    const at = localSecond();
    setClock(at);
    if (!fixedDay) setDay(at.slice(0, 10));
    setTime(at.slice(11, seconds ? 19 : 16));
  }
  return (
    <div className="time-panel">
      <div className="time-calendar">
        {fixedDay ? (
          <span>{calendarLabel(day)}</span>
        ) : (
          <label>
            <CalendarDays size={17} />
            <span aria-hidden="true">{calendarLabel(day)}</span>
            <ChevronDown size={14} />
            <input
              aria-label="日期（台北）"
              type="date"
              min={min?.slice(0, 10)}
              max={today()}
              value={day}
              onChange={(e) => setDay(e.target.value)}
            />
          </label>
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
  ...props
}: TimeProps & {
  className?: string;
  name?: string;
  invalidHint?: string;
}) {
  const { title, value, min, seconds, fixedDay, onChange } = props;
  const [open, edit] = useState(false);
  const compact = useCompact();
  const id = useId();
  const label = title + "（台北）" + (fixedDay ? " · " + fixedDay : "");
  const input = (
    <input
      type={fixedDay ? "time" : "datetime-local"}
      name={name}
      required
      min={min}
      max={
        fixedDay
          ? fixedDay === today()
            ? localInput().slice(11)
            : undefined
          : seconds
            ? localSecond()
            : localInput()
      }
      step={seconds ? 1 : 60}
      hidden={compact}
      aria-label={label}
      aria-invalid={invalidHint ? true : undefined}
      aria-describedby={invalidHint}
      value={value}
      onInvalid={(e) => {
        if (compact) {
          e.preventDefault();
          if (e.currentTarget.form?.querySelector(":invalid:not(fieldset)") === e.currentTarget)
            edit(true);
        }
      }}
      onChange={(e) => onChange(e.target.value)}
    />
  );
  return (
    <>
      <Field label={label} required className={className}>
        {compact ? (
          <button
            type="button"
            className="time-trigger"
            aria-haspopup="dialog"
            data-invalid={invalidHint ? true : undefined}
            aria-describedby={invalidHint}
            aria-labelledby={id}
            onClick={() => edit(true)}
          >
            <span id={id}>
              <span className="sr-only">{label} </span>
              {!fixedDay && value && <span>{value.slice(0, 10).replaceAll("-", "/")}</span>}
              <span>{(fixedDay ? value : value.slice(11)) || "選擇時間"}</span>
            </span>
            <Clock3 size={17} />
          </button>
        ) : (
          input
        )}
      </Field>
      {compact && input}
      <TimeSheet {...props} open={open} onOpenChange={edit} />
    </>
  );
}
