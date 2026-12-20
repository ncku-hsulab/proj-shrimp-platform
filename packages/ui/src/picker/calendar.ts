export type Precision = "date" | "month";

const pad = (n: number) => String(n).padStart(2, "0");
export function todayInTaipei() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
export function fromInput(text: string, kind: Precision) {
  const clean = text.normalize("NFKC").trim();
  const match =
    kind === "date"
      ? /^(\d{4})(?:[-/.](\d{1,2})[-/.](\d{1,2})|(\d\d)(\d\d))$/.exec(clean)
      : /^(\d{4})(?:[-/.](\d{1,2})|(\d\d))$/.exec(clean);
  if (!match || +match[1] < 1) return null;
  const month = Number(match[2] ?? match[kind === "date" ? 4 : 3]);
  if (month < 1 || month > 12) return null;
  const result = match[1] + "-" + pad(month);
  if (kind === "month") return result;
  const day = Number(match[3] ?? match[5]);
  if (day < 1 || day > daysIn(result)) return null;
  return result + "-" + pad(day);
}

export const fit = (s: string, min: string, max: string) => (s < min ? min : s > max ? max : s);
export function daysIn(month: string) {
  const last = new Date(month + "-01T00:00:00Z");
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return last.getUTCDate();
}
export function monthDays(month: string) {
  const start = new Date(month + "-01T00:00:00Z").getUTCDay();
  return Array.from({ length: daysIn(month) }, (_, i) => ({
    value: month + "-" + pad(i + 1),
    day: i + 1,
    column: ((start + i) % 7) + 1,
  }));
}
export function shiftMonth(value: string, steps: number) {
  const d = new Date(value.slice(0, 7) + "-01T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + steps);
  const year = d.getUTCFullYear();
  if (year < 1 || year > 9999) return value;
  const next = String(year).padStart(4, "0") + "-" + pad(d.getUTCMonth() + 1);
  return value.length === 7
    ? next
    : next + "-" + pad(Math.min(daysIn(next), Number(value.slice(-2))));
}
export function shiftDay(value: string, steps: number) {
  const d = new Date(value + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + steps);
  if (d.getUTCFullYear() < 1 || d.getUTCFullYear() > 9999) return value;
  return d.toISOString().slice(0, 10);
}
export const monthsOf = (year: string) =>
  Array.from({ length: 12 }, (_, i) => year + "-" + pad(i + 1));
export function displayDate(value: string) {
  const [year, month, day] = value.split("-");
  return year + " 年 " + Number(month) + " 月" + (day ? " " + Number(day) + " 日" : "");
}

export type CalendarView = Precision | "year";
type Bounds = { min: string; max: string };

// Only a complete, in-range input may move the calendar or be committed.
export function dateEntry(text: string, kind: Precision, { min, max }: Bounds) {
  const value = fromInput(text, kind);
  if (!value) {
    const monthly = kind === "month";
    const invalid = text.length >= (monthly ? 6 : 8);
    const hint = monthly ? "年、月 · 例如 202612" : "年、月、日 · 例如 20261220";
    const error = monthly ? "請確認年份與月份" : "請確認年月日，這個日期不存在";
    return { value: null, invalid, message: invalid ? error : hint };
  }
  if (value < min) return { value: null, invalid: true, message: "最早可選 " + displayDate(min) };
  if (value > max) return { value: null, invalid: true, message: "最晚可選 " + displayDate(max) };
  return { value, invalid: false, message: displayDate(value) };
}

function pageCells(view: CalendarView, cursor: string) {
  const year = cursor.slice(0, 4);
  const month = cursor.slice(0, 7);
  if (view === "date") {
    const days = monthDays(month);
    return {
      key: month,
      heading: displayDate(month),
      unit: "個月",
      firstColumn: days[0].column,
      values: days.map((day) => day.value),
    };
  }
  if (view === "month") {
    return {
      key: year,
      heading: year + " 年",
      unit: "年",
      firstColumn: 1,
      values: monthsOf(year),
    };
  }
  const start = Math.min(9988, Math.max(1, Math.floor(Number(year) / 12) * 12));
  return {
    key: String(start),
    heading: start + " – " + (start + 11),
    unit: "組年份",
    firstColumn: 1,
    values: Array.from({ length: 12 }, (_, i) => String(start + i).padStart(4, "0")),
  };
}

export function calendarPage(view: CalendarView, cursor: string, { min, max }: Bounds) {
  const cells = pageCells(view, cursor);
  // At coarser zoom levels, a partial month or year is still selectable.
  const length = cells.values[0].length;
  return {
    ...cells,
    view,
    cursor,
    min,
    max,
    current: cursor.slice(0, length),
    low: min.slice(0, length),
    high: max.slice(0, length),
  };
}

export type CalendarPage = ReturnType<typeof calendarPage>;

function offset({ cursor, min, max }: CalendarPage, months: number) {
  return fit(shiftMonth(cursor, months), min, max);
}

export function turnPage(page: CalendarPage, direction: -1 | 1, shift = false) {
  const stride = page.view === "year" ? 144 : page.view === "month" || shift ? 12 : 1;
  return offset(page, direction * stride);
}

export function drillInto(page: CalendarPage, cell: string) {
  const months =
    page.view === "year"
      ? (Number(cell) - Number(page.current)) * 12
      : Number(cell.slice(5)) - Number(page.current.slice(5));
  return offset(page, months);
}

export function moveCursor(page: CalendarPage, key: string, shift = false) {
  if (key === "PageUp" || key === "PageDown")
    return turnPage(page, key === "PageUp" ? -1 : 1, shift);
  const { view, values, current, firstColumn, cursor, min, max } = page;
  const width = view === "date" ? 7 : 3;
  const column = (values.indexOf(current) + firstColumn - 1) % width;
  const steps: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -width,
    ArrowDown: width,
    Home: -column,
    End: width - column - 1,
  };
  const n = steps[key];
  if (n === undefined) return null;
  return view === "date"
    ? fit(shiftDay(cursor, n), min, max)
    : offset(page, n * (view === "month" ? 1 : 12));
}
