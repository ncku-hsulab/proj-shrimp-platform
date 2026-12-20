import { describe, expect, it } from "vitest";
import type { Board, Event, Pond } from "@/api/types";
import { newDraft } from "./draft";
import { serialize } from "./serialize";
import { details } from "@/features/ledger/details";

const pond: Pond = {
  code: "NR2-3",
  site: "annan",
  status: "active",
  version: 3,
  zone: "測試區",
  attention: false,
  tagged: 0,
  todayFeeds: 1,
  todayGrams: 0,
  hasWeight: false,
  otherUnits: false,
  holdings: [{ batchId: "lot", sex: "mixed", count: 90 }],
};
const board: Board = {
  ponds: [pond],
  now: "2026-12-01T16:00:00+08:00",
  batches: [],
  shipments: [],
  revision: 3,
};
const original: Event = {
  actor: "original",
  site: "annan",
  pond: pond.code,
  id: "event",
  kind: "feed",
  source: "manual",
  at: "2026-12-01T04:15:37+08:00",
  recorded: "2026-12-02T14:25:17+08:00",
  summary: "停餌",
  data: {
    observation: {
      feed: {
        mode: "meal",
        meal: 1,
        stopped: true,
        lines: [
          { code: "A", unit: "kg", planned: 2.5, offered: 0, residual: 0, residualSeen: false },
        ],
      },
    },
  },
};
describe("record corrections and drafts", () => {
  it("preserves the original timestamp, planned quantities and explicit zero/false", () => {
    const req = { pond, event: original };
    const draft = newDraft(req, "feed");
    draft.values.note = "補登說明";
    const { entry, command } = serialize("feed", draft, req, board);
    expect(entry.at).toBe(original.at);
    expect(entry.supersedes).toBe(original.id);
    expect(command.data).toEqual(original.data.observation?.feed);
    draft.when = "2026-12-01T04:16";
    expect(serialize("feed", draft, req, board).entry.at).toBe("2026-12-01T04:16:00+08:00");
  });
  it("permits a skipped meal without product lines", () => {
    const d = newDraft({ pond }, "feed");
    d.values.stopped = "true";
    expect(serialize("feed", d, { pond }, board).command.data).toMatchObject({
      stopped: true,
      lines: [],
    });
  });
  it("only uses visible fields after switching from weighed and separating to direct transfer", () => {
    const d = newDraft({ pond }, "move");
    d.values = {
      ...d.values,
      count: "12",
      bagWeightG: "500",
      meanWeightG: "12",
      basis: "counted",
      reason: "transfer",
    };
    d.destinations = [{ pond: "NR1-1", count: "12", sex: "female", version: 4 }];
    const c = serialize("move", d, { pond }, board);
    expect(c.command.data).toEqual({
      reason: "transfer",
      count: 12,
      basis: "counted",
      destinations: [{ pond: "NR1-1", count: 12, version: 4 }],
    });
  });
  it("retains stock identifiers and both parental references in the display and export", () => {
    const batch = {
      name: "batch-1",
      mother: "M1",
      father: "F1",
      generation: "F3",
      method: "測試",
      n5: 300,
    };
    const rows = Object.fromEntries(
      details({
        ...original,
        kind: "stock",
        data: { stock: { batch, count: 2, basis: "estimated" } },
      }),
    );
    expect(rows).toMatchObject({
      批次名稱: "batch-1",
      代數: "F3",
      母蝦眼標: "M1",
      父系或公蝦眼標: "F1",
      N5: "300 尾",
    });
  });
});

describe("從投料月曆補登", () => {
  it("保留安南的上月作業日，實際時間和餐次請使用者填寫", () => {
    const request = { pond, feedDay: "2024-02-29" };
    const draft = newDraft(request, "feed");
    draft.values.stopped = "true";
    expect(draft.when).toBe("2024-02-29T");
    expect(draft.values.meal).toBe("");
    expect(() => serialize("feed", draft, request, board)).toThrow(/投餵時間/);
    draft.when = "2024-03-01T00:36";
    expect(() => serialize("feed", draft, request, board)).toThrow(/餐次/);
    draft.values.meal = "4";
    const saved = serialize("feed", draft, request, board);
    expect(saved.entry.at).toBe("2024-03-01T00:36:00+08:00");
    expect(saved.command.data).toMatchObject({ day: "2024-02-29", meal: 4, stopped: true });
  });
  it("花蓮只能送出選定日期的日總量", () => {
    const request = { pond: { ...pond, site: "hualien" as const }, feedDay: "2024-12-31" };
    const draft = newDraft(request, "feed");
    draft.values.stopped = "true";
    draft.when = "2025-01-01T15:30";
    expect(() => serialize("feed", draft, request, { ...board, ponds: [request.pond] })).toThrow(
      /投餵時間/,
    );
    draft.when = "2024-12-31T15:30";
    expect(
      serialize("feed", draft, request, { ...board, ponds: [request.pond] }).command.data,
    ).toMatchObject({ mode: "daily", stopped: true });
  });
});

describe("換水比例", () => {
  it.each([
    ["", undefined],
    ["0", 0],
    ["32.55", 32.55],
    ["100", 100],
  ] as const)("保留未填和實際比例 %s", (raw, n) => {
    const req = { pond };
    const draft = newDraft(req, "journal");
    Object.assign(draft.values, { text: "測試換水", waterChangePercent: raw });
    expect(serialize("journal", draft, req, board).command.data).toMatchObject({
      waterChangePercent: n,
    });
  });
  it("收合後的欄位仍檢查上下限", () => {
    const req = { pond };
    const draft = newDraft(req, "journal");
    Object.assign(draft.values, { text: "測試換水", waterChangePercent: "100.5" });
    expect(() => serialize("journal", draft, req, board)).toThrow(/換水比例/);
    draft.values.waterChangePercent = "-2";
    expect(() => serialize("journal", draft, req, board)).toThrow();
  });
});

describe("水質原始讀值", () => {
  const read = (values: Record<string, string>) => {
    const d = newDraft({ pond }, "water");
    Object.assign(d.values, values);
    return serialize("water", d, { pond }, board).command.data;
  };
  it("切換只帶目前顯示的 pH，單值 0 與範圍兩端都可保留", () => {
    const values = { temperature: "0", ph: "0", phMin: "7.33", phMax: "8.02" };
    expect(read({ ...values, phMode: "range" })).toEqual({
      kind: "routine",
      temperature: 0,
      phMin: 7.33,
      phMax: 8.02,
    });
    expect(read({ ...values, phMode: "single" })).toEqual({
      kind: "routine",
      temperature: 0,
      ph: 0,
    });
  });
  it("原單區間和未填數值的水色可直接保留", () => {
    expect(read({ phMin: "0", phMax: "14" })).toEqual({ kind: "routine", phMin: 0, phMax: 14 });
    expect(read({ ph: "", color: "茶褐色" })).toEqual({ kind: "routine", color: "茶褐色" });
  });
  const invalid: Record<string, string>[] = [
    { ph: "7.1", phMin: "7", phMax: "7.5" },
    { phMode: "range", ph: "7.1", oxygen: "0" },
    { phMode: "single", phMin: "7.1", phMax: "7.2", oxygen: "0" },
    { phMin: "7" },
    { phMax: "7" },
    { phMin: "8", phMax: "7" },
    { ph: "15" },
    { temperature: "60.1" },
  ];
  it.each(invalid)("拒絕互斥、缺漏或超出限制的數值 %o", (input) => {
    expect(() => read(input)).toThrow();
  });
});
