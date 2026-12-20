import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  PencilLine,
} from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  calendarPage,
  dateEntry,
  displayDate,
  drillInto,
  fit,
  fromInput,
  moveCursor,
  todayInTaipei,
  turnPage,
  type CalendarPage,
  type CalendarView,
  type Precision,
} from "./calendar";

type Props = {
  kind: Precision;
  value: string;
  min: string;
  max: string;
  clearable: boolean;
  choose: (value: string) => void;
  first: string;
};

const weekdays = Array.from("日一二三四五六");

export function CalendarPanel(props: Props) {
  const { kind, value, min, max, clearable, choose, first } = props;
  const monthly = kind === "month";
  const [now] = useState(() => todayInTaipei().slice(0, monthly ? 7 : 10));
  const [view, zoom] = useState<CalendarView>(kind);
  const [cursor, move] = useState(() => fit(fromInput(value, kind) ?? now, min, max));
  const [typing, edit] = useState<null | string>(first || null);
  const grid = useRef<HTMLFieldSetElement>(null);
  const focusOnMove = useRef(false);
  const page = calendarPage(view, cursor, props);
  const entry = typing === null ? null : dateEntry(typing, kind, props);

  function focusCell() {
    grid.current
      ?.querySelector<HTMLButtonElement>('[tabindex="0"]')
      ?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    if (!focusOnMove.current) return;
    focusOnMove.current = false;
    focusCell();
  }, [cursor, view]);

  function select(cell: string) {
    if (view === kind) return choose(cell);
    move(drillInto(page, cell));
    zoom(view === "year" ? "month" : "date");
    focusOnMove.current = true;
  }
  function navigate(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^\d$/.test(e.key)) {
      e.preventDefault();
      edit(e.key);
      return;
    }
    const next = moveCursor(page, e.key, e.shiftKey);
    if (next === null) return;
    e.preventDefault();
    focusOnMove.current = true;
    move(next);
  }
  function typeDate(raw: string) {
    edit(raw);
    const next = dateEntry(raw, kind, props).value;
    if (next) {
      zoom(kind);
      move(next);
    }
  }
  function toggleInput() {
    if (typing === null) {
      zoom(kind);
      edit(value.replaceAll("-", "/"));
    } else {
      edit(null);
      focusCell();
    }
  }

  return (
    <div className="field-calendar" data-view={view} data-precision={kind}>
      {typing !== null && entry ? (
        <DateInput monthly={monthly} text={typing} entry={entry} edit={typeDate} choose={choose} />
      ) : (
        <CalendarHeader
          page={page}
          move={move}
          zoom={() => {
            focusOnMove.current = true;
            zoom(view === "year" ? kind : view === "date" ? "month" : "year");
          }}
        />
      )}
      <fieldset
        className="calendar-grid"
        data-view={view}
        key={page.key}
        ref={grid}
        aria-label={page.heading}
      >
        {view === "date" &&
          weekdays.map((day) => (
            <span key={day} aria-hidden>
              {day}
            </span>
          ))}
        {page.values.map((cell, i) => {
          const current = cell === page.current;
          const text =
            view === "date" ? String(i + 1) : view === "month" ? String(i + 1) + " 月" : cell;
          return (
            <button
              type="button"
              key={cell}
              data-date={cell}
              onKeyDown={navigate}
              onFocus={(e) => revealCell(e.currentTarget)}
              data-picker-focus={current && typing === null ? true : undefined}
              tabIndex={current ? 0 : -1}
              aria-current={cell === now.slice(0, cell.length) ? "date" : undefined}
              aria-pressed={cell === (entry?.value ?? value).slice(0, cell.length)}
              aria-label={view === "year" ? cell + " 年" : displayDate(cell)}
              style={i === 0 ? { gridColumnStart: page.firstColumn } : undefined}
              disabled={cell < page.low || cell > page.high}
              onClick={() => select(cell)}
            >
              {text}
            </button>
          );
        })}
      </fieldset>
      <div className="calendar-actions">
        <button
          type="button"
          onClick={toggleInput}
          aria-label={typing !== null ? "回到日曆" : "鍵盤輸入"}
        >
          {typing !== null ? <CalendarDays size={17} /> : <PencilLine size={17} />}
        </button>
        {typing === null && clearable && !!value && (
          <button type="button" onClick={() => choose("")}>
            清除
          </button>
        )}
        <button type="button" disabled={now < min || now > max} onClick={() => choose(now)}>
          {monthly ? "本月" : "今天"}
        </button>
      </div>
    </div>
  );
}

function CalendarHeader({
  page,
  move,
  zoom,
}: {
  page: CalendarPage;
  move: (cursor: string) => void;
  zoom: () => void;
}) {
  return (
    <div className="calendar-top">
      <button type="button" className="calendar-zoom" aria-live="polite" onClick={zoom}>
        {page.heading}
        <ChevronDown size={16} />
      </button>
      <button
        type="button"
        aria-label={"上一" + page.unit}
        disabled={page.values[0] <= page.low}
        onClick={() => move(turnPage(page, -1))}
      >
        <ChevronLeft size={18} />
      </button>
      <button
        type="button"
        aria-label={"下一" + page.unit}
        disabled={page.values.at(-1)! >= page.high}
        onClick={() => move(turnPage(page, 1))}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
}

function DateInput({
  monthly,
  text,
  entry,
  edit,
  choose,
}: {
  monthly: boolean;
  text: string;
  entry: ReturnType<typeof dateEntry>;
  edit: (raw: string) => void;
  choose: Props["choose"];
}) {
  const previewId = useId();
  function submit() {
    if (entry.value) choose(entry.value);
  }
  return (
    <>
      <div className="calendar-type">
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={10}
          aria-label={monthly ? "輸入月份" : "輸入日期"}
          aria-describedby={previewId}
          aria-invalid={entry.invalid || undefined}
          data-picker-focus=""
          ref={focusText}
          placeholder={monthly ? "YYYYMM" : "YYYYMMDD"}
          value={text}
          onChange={(e) => edit(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.key !== "Enter") return;
            e.preventDefault();
            submit();
          }}
        />
        <button type="button" disabled={!entry.value} onClick={submit} aria-label="套用">
          <Check size={19} />
        </button>
      </div>
      <output className="date-preview" id={previewId} data-problem={entry.invalid || undefined}>
        {entry.message}
      </output>
    </>
  );
}

// Confine keyboard navigation to the calendar, never its parent sheet.
function revealCell(cell: HTMLButtonElement) {
  const panel = cell.closest<HTMLElement>(".field-calendar");
  if (!panel) return;
  const bounds = panel.getBoundingClientRect();
  const row = cell.getBoundingClientRect();
  const scale = bounds.height / panel.offsetHeight || 1;
  if (row.top < bounds.top) panel.scrollTop -= (bounds.top - row.top) / scale + 5;
  else if (row.bottom > bounds.bottom) panel.scrollTop += (row.bottom - bounds.bottom) / scale + 5;
}

function focusText(input: HTMLInputElement | null) {
  if (!input) return;
  const panel = input.closest<HTMLElement>(".field-calendar");
  if (panel) panel.scrollTop = 0;
  input.focus({ preventScroll: true });
  if (input.value.length > 1) input.select();
}
