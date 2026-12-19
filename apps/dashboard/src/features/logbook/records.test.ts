import { describe, expect, test } from "vitest";
import type { WorkItem, WorkStart } from "@/api/types";
import { allowedActions, makeStart, matchWork, startDraft, summary, workbook } from "./records";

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
