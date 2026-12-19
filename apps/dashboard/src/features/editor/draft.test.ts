import { describe, expect, it } from "vitest";
import type { Board, Event, Pond } from "@/api/types";
import { newDraft, serialize } from "./draft";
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
