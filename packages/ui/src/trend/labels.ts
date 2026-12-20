import type { Frame, Reading, TrendData } from "./data";

const dateFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", ...options });
const day = dateFormat({ year: "numeric", month: "2-digit", day: "2-digit" });
const shortDay = dateFormat({ month: "2-digit", day: "2-digit" });
const clock = dateFormat({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const preciseClock = dateFormat({
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export function timeAxis(frames: readonly Frame[]) {
  const first = frames[0].time,
    last = frames[frames.length - 1].time;
  const span = last - first;
  const long = span >= 300 * 86_400_000;
  const short = span > 0 && span < 3 * 86_400_000 && frames.some((frame) => frame.timed);
  const withDay = short && day.format(first) !== day.format(last);
  const time = span < 240_000 ? preciseClock : clock;
  function formatX(t: number) {
    if (!span) return day.format(t) + (frames[0].timed ? ` ${time.format(t)}` : "");
    if (short) return (withDay ? `${shortDay.format(t)} ` : "") + time.format(t);
    return long ? day.format(t) : shortDay.format(t);
  }
  return { first, last, span, formatX };
}

export function readoutTime(frames: readonly Frame[], index: number) {
  const frame = frames[index];
  const sameMinute = (other: Frame | undefined) =>
    other && Math.floor(other.time / 60000) === Math.floor(frame.time / 60000);
  const timestamp =
    sameMinute(frames[index - 1]) || sameMinute(frames[index + 1]) ? preciseClock : clock;

  return shortDay.format(frame.time) + (frame.timed ? " " + timestamp.format(frame.time) : "");
}

export function describe(data: TrendData, frame: Frame, unit: string, decimals: number) {
  const title = day.format(frame.time) + (frame.timed ? ` ${preciseClock.format(frame.time)}` : "");
  const number = new Intl.NumberFormat("zh-TW", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const rows = data.lines.flatMap(({ name, color }, i) => {
    const readings: (Reading | undefined)[] = frame.readings[i] ?? [undefined];
    return readings.map((reading) => ({
      name,
      color,
      note: reading?.note,
      value: reading?.value,
      text: !reading
        ? "無紀錄"
        : reading.value === null
          ? "缺測"
          : `${number.format(reading.value)} ${unit}`,
    }));
  });
  const summary = [
    title,
    ...rows.map((row) => [row.name, row.text, row.note].filter(Boolean).join(" ")),
  ].join("，");
  const chosen = rows.findLast((row) => row.value != null) ?? rows[0];
  return { title, rows, summary, chosen };
}
