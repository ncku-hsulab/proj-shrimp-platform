import { describe, it, expect } from "vitest";
import type { Catalog, RoundReferences, RoundReference, Material, Event } from "@/api/types";
import { applyReference, changeFeedDay, feedReference } from "./dailyFeed";
import { emptyFeed, type Draft } from "./draft";
import { labelOfFeed } from "@/features/workflow/useDailyFeed";

const day = "2028-03-12",
  at = day + "T11:30:00+08:00";
const draft: Draft = {
  entry: { id: "request", site: "hualien", pond: "6-1", cycleId: "A", version: 13, at },
  when: at.slice(0, 16),
  values: {},
  lines: [emptyFeed()],
  stages: [],
  destinations: [],
};
const row: RoundReference = {
  pond: "6-1",
  cycleId: "A",
  version: 13,
  entries: [],
  feedCode: "0",
  mixedCodes: false,
  sampleAt: "2028-03-01T02:00:00+08:00",
};
const refs = (patch?: Partial<RoundReference>): RoundReferences => ({
  site: "hualien",
  date: day,
  rows: [{ ...row, ...patch }],
});
const item: Material = {
  category: "feed",
  site: "hualien",
  id: "code",
  version: 1,
  active: true,
  code: "0",
  name: "零號",
  unit: "kg",
};
const catalog = (patch?: Partial<Material>): Catalog => ({
  items: [{ item: { ...item, ...patch }, actor: "agent", at }],
});
const zero: Event = {
  site: "hualien",
  pond: "6-1",
  kind: "feed",
  at,
  recorded: at,
  id: "zero",
  summary: "停餌",
  source: "manual",
  actor: "agent",
  data: { observation: { feed: { mode: "daily", stopped: true, lines: [] } } },
};
describe("花蓮日總量", () => {
  it("保留零號料號並依公克登記，沿用當時品項版本", () => {
    const ref = feedReference(draft, refs(), catalog());
    expect(applyReference(draft, ref).lines[0]).toMatchObject({
      code: "0",
      materialId: "code",
      materialVersion: "1",
      unit: "g",
      sampleDay: day,
    });
    expect(feedReference(draft, refs({ feedCode: "舊料號" }), catalog()).sample?.materialId).toBe(
      "",
    );
  });
  it("只有同場、同池期、當月且在所選日期前的單一料號可帶入", () => {
    for (const patch of [
      { version: 12 },
      { pond: "6-2" },
      { cycleId: "B" },
      { sampleAt: "2028-02-29T09:00" },
      { sampleAt: "2028-03-13T09:00" },
      { feedCode: "" },
    ])
      expect(feedReference(draft, refs(patch), catalog())).toEqual({});
    expect(feedReference(draft, { ...refs(), site: "annan" }, catalog())).toEqual({});
    expect(feedReference(draft, refs({ mixedCodes: true }), catalog())).toEqual({ mixed: true });
    expect(
      feedReference({ ...draft, entry: { ...draft.entry, supersedes: "past" } }, refs(), catalog()),
    ).toEqual({});
    for (const c of [
      catalog({ active: false }),
      catalog({ category: "carbon" }),
      catalog({ unit: "mL" }),
      undefined,
    ])
      expect(feedReference(draft, refs(), c)).toEqual({});
  });
  it("先顯示原單，區分停餌、零、未知和非重量單位", () => {
    expect(feedReference(draft, refs({ entries: [zero] }), catalog())).toEqual({ existing: zero });
    expect(labelOfFeed()).toBe("未登記");
    expect(labelOfFeed(zero)).toBe("停餌");
    const total = (unit: "g" | "kg" | "尾", offered?: number) =>
      labelOfFeed({
        ...zero,
        data: {
          observation: {
            feed: { mode: "daily", stopped: false, lines: [{ code: "0", unit, offered }] },
          },
        },
      });
    expect(total("g", 0)).toBe("0 g");
    expect(total("kg", 0.3)).toBe("300 g");
    expect(total("g")).toBe("查看原單");
    expect(total("尾", 13)).toBe("查看原單");
  });
  it("保留手動更換與混料，改日清除先前的自動帶入", () => {
    const ref = feedReference(draft, refs(), catalog());
    const edits: Record<string, string>[] = [
      { manual: "yes" },
      { code: "new" },
      { offered: "0" },
      { unit: "kg" },
      { planned: "1" },
    ];
    for (const patch of edits) {
      const d: Draft = { ...draft, lines: [{ ...emptyFeed(), ...patch }] };
      expect(applyReference(d, ref)).toBe(d);
    }
    const t = applyReference(draft, ref);
    const mixed = { ...t, lines: [...t.lines, { code: "custom", manual: "yes" }] };
    expect(applyReference(mixed, ref)).toBe(mixed);
    expect(changeFeedDay(mixed, at)).toBe(mixed.lines);
    const [auto, manual] = changeFeedDay(mixed, "2028-04-01");
    expect(auto).toMatchObject({ code: "", materialId: "", materialVersion: "" });
    expect(manual.code).toBe("custom");
  });
});
