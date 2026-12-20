import { describe, expect, it } from "vitest";
import type { Board, Pond } from "@/api/types";
import { newDraft } from "./draft";
import { draftRevision, slotFor } from "./draftRevision";

const source: Pond = {
  code: "NR1-1",
  zone: "育成",
  site: "annan",
  status: "active",
  cycleId: "A",
  version: 1,
  attention: false,
  tagged: 0,
  todayFeeds: 0,
  todayGrams: 0,
  hasWeight: false,
  otherUnits: false,
  holdings: [],
};
const destination = { ...source, code: "NR1-2", version: 7, cycleId: "B" };
const board: Board = {
  ponds: [source, destination],
  batches: [],
  shipments: [],
  revision: 1,
  now: "2026-11-23T11:00:00+08:00",
};
function transfer() {
  const draft = newDraft({ pond: source }, "move");
  draft.destinations = [{ pond: destination.code, version: 6, count: "0", sex: "" }];
  return draft;
}
describe("從草稿核對現況", () => {
  it("同池換期就算版號相同也不可沿用", () => {
    const draft = transfer();
    const next = { ...board, ponds: [{ ...source, cycleId: "C" }, destination] };
    const state = draftRevision(draft, "move", next);
    expect(state.outdated).toBe(true);
    expect(state.periodChanged).toBe(true);
    expect(state.reviewed()).toBeUndefined();
  });
  it("只在核對後更新該場的目的池版號，保留輸入和舊請求", () => {
    const draft = transfer();
    const other: Pond = { ...destination, site: "hualien", version: 30 };
    const state = draftRevision(draft, "move", { ...board, ponds: [other, ...board.ponds] });
    expect(state.updatedDestinations.map((row) => row.pond)).toEqual(["NR1-2"]);
    const checked = state.reviewed()!;
    expect(checked.entry.id).not.toEqual(draft.entry.id);
    expect(checked.destinations[0]).toMatchObject({ version: 7, count: "0" });
    expect(draft.destinations[0].version).toBe(6);
    expect(draftRevision(checked, "move", board).outdated).toBe(false);
  });
  it("零實收和減損不接受尚未核對的分池版本", () => {
    const draft = transfer();
    draft.values.received = "0";
    draft.values.reason = "loss";
    for (const kind of ["receive", "move"] as const) {
      const state = draftRevision(draft, kind, board);
      expect(state.outdated).toBe(false);
      expect(state.reviewed()?.destinations[0].version).toBe(6);
    }
    draft.values.received = "3";
    expect(draftRevision(draft, "receive", board).outdated).toBe(true);
  });
  it("相同池號的日料、跨場和巡檢草稿各自保留", () => {
    const request = { pond: source, feedDay: "2026-11-23" };
    const keys = [
      slotFor(request, "feed"),
      slotFor({ ...request, feedDay: "2026-11-24" }, "feed"),
      slotFor({ ...request, pond: { ...source, site: "hualien" } }, "feed"),
      slotFor({ pond: source }, "journal"),
      slotFor({ pond: source, assignment: "checklist" }, "journal"),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });
});
