import { describe, expect, test } from "vitest";
import type { WorkItem, WorkStart } from "@/api/types";
import {
  adjacentMonth,
  matchingStep,
  priority,
  workGroups,
  allowedActions,
  makeStart,
  matchWork,
  startDraft,
  summary,
  workbook,
} from "./records";

function task(overrides: Partial<WorkStart> = {}): WorkItem {
  const start: WorkStart = {
    id: crypto.randomUUID(),
    site: "annan",
    at: "2028-03-01T01:10:00+08:00",
    detail: "前班觀測",
    title: "交班",
    kind: "algae",
    done: false,
    ...overrides,
  };
  return {
    start,
    updated: start.at,
    status: "open",
    stock: 0,
    version: 1,
    steps: [
      {
        actor: "日班",
        at: start.at,
        recorded: start.at,
        detail: start.detail,
        action: "start",
        id: start.id,
      },
    ],
  };
}

describe("跨月場務", () => {
  test("同日多單只計一天，測到零不等於未測，跨月及作廢單不進本月合計", () => {
    const rows = [
      task({ output: { tube: 0, flask: 5, usedL: 0.25 } }),
      task({ output: { flask: 2, usedL: 2.75 } }),
      task({ at: "2028-02-29T23:59:59+08:00", output: { cab: 37 } }),
      task({ at: "2028-03-02T01:00:00+08:00", kind: "cleaning" }),
      { ...task({ output: { cab: 5, flab: 8 } }), status: "void" as const },
    ];
    expect(summary(rows, "2028-03")).toEqual({
      days: 1,
      tube: 0,
      flask: 7,
      usedL: 3,
      cab: undefined,
      flab: undefined,
    });
    const sheets = workbook({ site: "annan", month: "2028-03", items: rows }, true);
    expect(sheets.map((s) => s.rows.length)).toEqual([6, 6, 2, 5]);
    expect(sheets[2]?.rows[1]).toEqual([
      true,
      "安南試驗場",
      "2028-03",
      1,
      0,
      7,
      undefined,
      undefined,
      3,
    ]);
    expect(sheets[3]?.rows.at(-1)).toContain("已作廢");
  });
  test("搜尋跨班回覆和設備，作廢後不可回覆", () => {
    const item = task({ kind: "maintenance", equipment: "UF-2", pond: "LR1" });
    item.steps.push({
      ...item.steps[0]!,
      id: crypto.randomUUID(),
      actor: "夜班",
      detail: "複核過濾機",
    });
    expect(matchWork(item, "all", " uf-2 ", "maintenance")).toBe(true);
    expect(matchWork(item, "open", "過濾", "")).toBe(true);
    expect(matchWork(item, "open", "夜班", "")).toBe(true);
    expect(matchWork(item, "open", "LR1", "visit")).toBe(false);
    item.status = "void";
    expect(matchWork(item, "open", "", "")).toBe(false);
    expect(allowedActions(item)).toEqual([]);
  });
  test("批號和單位只會保留在備餌單，零觀測仍可送出", () => {
    const d = startDraft("hualien", "preparation");
    expect(() => makeStart(d)).toThrow("主旨");
    d.title = " 早班 ";
    d.detail = "已核對";
    expect(() => makeStart(d)).toThrow("批號");
    d.lot = " X-7 ";
    expect(makeStart(d)).toMatchObject({ lot: "X-7", title: "早班", unit: "份" });
    d.kind = "algae";
    expect(() => makeStart(d)).toThrow("藻房");
    d.output = { usedL: 0 };
    expect(makeStart(d)).toMatchObject({ output: { usedL: 0 } });
    d.kind = "handover";
    const note = makeStart(d);
    expect(note).not.toHaveProperty("unit");
    expect(note).not.toHaveProperty("lot");
    expect(note).not.toHaveProperty("output");
  });
  test("有庫存時不能結案，庫存清空後仍保留批號歷程", () => {
    const item = task({ kind: "preparation", lot: "A7", unit: "g" });
    expect(allowedActions(item)).toEqual(["note", "store", "close", "void"]);
    item.steps.push({ ...item.steps[0]!, action: "store", quantity: 3 });
    item.stock = 3;
    expect(allowedActions(item)).toEqual(["note", "store", "issue"]);
    item.stock = 0;
    expect(allowedActions(item)).toEqual(["note", "store", "close"]);
    item.status = "done";
    expect(allowedActions(item)).toEqual(["reopen"]);
  });
});

describe("場務工作清單", () => {
  test("優先追蹤僅包含逾期、今日到期及未結案的異常，結案或作廢後移出", () => {
    const day = "2028-03-03";
    const late = task({ kind: "maintenance", due: "2028-03-02" });
    const today = task({ kind: "incident", due: day });
    const incident = task({ kind: "incident" });
    const later = task({ kind: "handover", due: "2028-03-04" });
    expect([late, today, incident, later].map((i) => priority(i, day))).toEqual([
      "late",
      "today",
      "incident",
      undefined,
    ]);
    for (const item of [late, today, incident]) {
      expect(matchWork(item, "priority", "", "", day)).toBe(true);
      for (const status of ["done", "void"] as const) {
        expect(matchWork({ ...item, status }, "priority", "", "", day)).toBe(false);
      }
    }
    expect(matchWork(later, "priority", "", "", day)).toBe(false);
  });
  test("相同期限依原更新順序，改變檢視不改動原始紀錄", () => {
    const day = "2028-03-03";
    const incident = task({ kind: "incident" });
    const late = task({ due: "2028-03-01" });
    const due = task({ due: day });
    const another = task({ due: day });
    const open = task();
    const done = { ...task(), status: "done" as const };
    const rows = [done, incident, open, due, another, late];
    expect(workGroups(rows, day, "priority").map((g) => g.rows)).toEqual([
      [late, due, another, incident],
      [open],
      [done],
    ]);
    expect(workGroups(rows, day, "latest")[0]?.rows).toEqual([
      done,
      incident,
      open,
      due,
      another,
      late,
    ]);
  });
  test("全形字元和半形等效並可找到較早領用的目的池與操作名稱", () => {
    const item = task({ kind: "preparation", lot: "BA-5" });
    const base = item.steps[0]!;
    const earlier = {
      ...base,
      action: "issue" as const,
      pond: "LR1",
      detail: "早班領用",
      id: crypto.randomUUID(),
    };
    item.steps.push(earlier, {
      ...base,
      id: crypto.randomUUID(),
      action: "note",
      detail: "已核帳",
    });
    expect(matchWork(item, "preparation", "ｂａ－５", "")).toBe(true);
    expect(matchWork(item, "preparation", "領用出庫", "")).toBe(true);
    expect(matchingStep(item, " LR１ ")).toBe(earlier);
    expect(matchingStep(item, "  ")).toBeUndefined();
    expect(matchingStep(item, "不存在")).toBeUndefined();
  });
  test("跨年和閏月的月份導覽不偏移", () => {
    expect(adjacentMonth("2028-01", -1)).toBe("2027-12");
    expect(adjacentMonth("2027-12", 1)).toBe("2028-01");
    expect(adjacentMonth("2028-03", -1)).toBe("2028-02");
    expect(adjacentMonth("2028-02", 1)).toBe("2028-03");
  });
});
