import { expect, it } from "vitest";
import type { Diary, Event, WorkItem } from "@/api/types";
import { lastDate, timeline } from "./timeline";

const feb = "2028-02-29T22:30:00+08:00";
const mar = "2028-03-01T01:20:00+08:00";
const follow = "2028-03-01T08:05:00+08:00";
const item: WorkItem = {
  start: {
    site: "hualien",
    at: feb,
    pond: "6-1",
    id: "A",
    detail: "記錄",
    kind: "handover",
    title: "交班",
    done: false,
  },
  steps: [
    { id: "A", action: "start", at: feb, detail: "記錄", actor: "a", recorded: mar },
    { id: "B", action: "note", at: follow, detail: "複測", actor: "b", recorded: follow },
  ],
  version: 2,
  status: "open",
  stock: 0,
  updated: follow,
};
const note: Event = {
  id: "note",
  site: "hualien",
  pond: "6-1",
  at: mar,
  actor: "c",
  summary: "池月誌",
  kind: "journal",
  data: {
    observation: {
      journal: { kind: "monthly", text: "雨後巡查", action: "觀察", waterChangePercent: 0 },
    },
  },
  recorded: follow,
  source: "manual",
};
const book: Diary = {
  site: "hualien",
  month: "2028-03",
  notes: [note],
  days: [
    { date: "2028-03-01", count: 32 },
    { date: "2028-03-03", count: 14 },
  ],
};
it("跨月交班按實際發生日期合併，只列有效步驟，不改動作業筆數", () => {
  const list = timeline(book, [
    item,
    { ...item, status: "void" },
    { ...item, start: { ...item.start, site: "annan" } },
  ]);
  expect(list.map((d) => [d.date, d.count])).toEqual([
    ["2028-03-03", 14],
    ["2028-03-01", 32],
  ]);
  expect(list[1].notes.map((n) => n.key)).toEqual(["B", "note"]);
  expect(list[1].notes[1]).toMatchObject({ monthly: true, text: "雨後巡查\n處置　觀察\n換水 0%" });
  expect(
    timeline({ ...book, month: "2028-02", days: [], notes: [] }, [item])[0].notes.map((n) => n.key),
  ).toEqual(["A"]);
});
it("依回覆指定池位或沿用交班原池，不混入全場交班", () => {
  const rows = [
    item,
    { ...item, start: { ...item.start, pond: undefined } },
    { ...item, steps: [{ ...item.steps[1], id: "new", pond: "6-2" }] },
  ];
  expect(timeline({ ...book, pond: "6-1" }, rows)[1].notes.map((n) => n.key)).toEqual([
    "B",
    "note",
  ]);
  expect(
    timeline({ ...book, pond: "6-2", notes: [], days: [] }, rows)[0].notes.map((n) => n.key),
  ).toEqual(["new"]);
});
it("本月預設今天，回填舊月份預設當月最後一天", () => {
  expect(lastDate("2028-02", "2028-03-08")).toBe("2028-02-29");
  expect(lastDate("2028-03", "2028-03-08")).toBe("2028-03-08");
});
