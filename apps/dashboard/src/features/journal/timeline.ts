import type { Diary, Event, WorkItem } from "@/api/types";
import { journals, kinds } from "@/lib/farm";

export type Note = {
  key: string;
  at: string;
  subject: string;
  actor: string;
  pond?: string;
  text: string;
  event?: Event;
  work?: WorkItem;
  monthly: boolean;
};
export type Day = { date: string; count: number; notes: Note[] };
export function timeline(diary: Diary, items: WorkItem[]): Day[] {
  const days = new Map<string, Day>();
  for (const d of diary.days) days.set(d.date, { ...d, notes: [] });
  function append(note: Note) {
    if (note.at.slice(0, 7) !== diary.month) return;
    const date = note.at.slice(0, 10);
    const day = days.get(date) ?? { date, count: 0, notes: [] };
    day.notes.push(note);
    days.set(date, day);
  }
  for (const e of diary.notes) {
    const j = e.data.observation?.journal;
    const text = j
      ? [
          j.text,
          j.cause && "原因　" + j.cause,
          j.action && "處置　" + j.action,
          j.result && "結果　" + j.result,
          j.waterChangePercent !== undefined && "換水 " + j.waterChangePercent + "%",
          e.note,
        ]
          .filter(Boolean)
          .join("\n")
      : [e.summary, e.note].filter(Boolean).join("\n");
    append({
      key: e.id,
      at: e.at,
      subject: j ? journals[j.kind] : kinds[e.kind],
      actor: e.actor,
      pond: e.pond,
      text,
      monthly: j?.kind === "monthly",
      event: e,
    });
  }
  for (const item of items) {
    // A logbook thread carries its full history across months. Group each step
    // by occurrence, never by the time it was entered or the latest reply.
    if (item.start.site !== diary.site || item.status === "void") continue;
    for (const step of item.steps) {
      const pond = step.pond || item.start.pond;
      if (diary.pond && diary.pond !== pond) continue;
      append({
        key: step.id,
        at: step.at,
        pond,
        subject: item.start.title,
        actor: step.actor,
        text: step.detail,
        work: item,
        monthly: false,
      });
    }
  }
  const list = [...days.values()].sort((a, b) => b.date.localeCompare(a.date));
  for (const day of list) day.notes.sort((a, b) => b.at.localeCompare(a.at));
  return list;
}

export function lastDate(month: string, now: string) {
  if (month === now.slice(0, 7)) return now;
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m, 0)).toISOString().slice(0, 10);
}
