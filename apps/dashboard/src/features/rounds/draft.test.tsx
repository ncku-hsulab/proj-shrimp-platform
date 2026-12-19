import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Board, Pond } from "@/api/types";
import { editCell, eligible, feedCells, groups, removeRow, reviewRound, type Draft } from "./draft";
import { RoundGrid } from "./RoundGrid";

const first: Pond = {
  site: "hualien",
  zone: "合成區",
  code: "T01",
  status: "active",
  cycleId: "a",
  version: 4,
  openedAt: "2025-12-01T06:00:00+08:00",
  holdings: [],
  tagged: 0,
  attention: false,
  hasWeight: false,
  otherUnits: false,
  todayFeeds: 0,
  todayGrams: 0,
};
const second: Pond = { ...first, code: "T02", cycleId: "b", version: 8 };
const board: Board = {
  now: "2025-12-14T17:20:00Z",
  revision: 15,
  ponds: [first, second],
  batches: [],
  shipments: [],
};
const now = "2025-12-15T01:20";
const blank: Draft = { when: "2025-12-15T00:01", kind: "routine", rows: {} };
const edited = editCell(editCell(blank, first, "ph", "７．８"), second, "tan", "0");
const review = (draft: Draft, source = board) =>
  reviewRound(source, "hualien", "water", draft, now);

describe("批次巡池", () => {
  it("分欄修改合成同一池記錄，保留零、空白、台北時間和重送識別碼", () => {
    const draft = editCell(editCell(edited, first, "kh", "125.5"), first, "tan", " ");
    const batch = review({ ...draft, when: now, kind: "retest" });
    expect(batch.items).toHaveLength(2);
    expect(batch.items[0].water).toEqual({ kind: "retest", ph: 7.8, kh: 125.5 });
    expect(batch.items[1].water).toEqual({ kind: "retest", tan: 0 });
    expect(batch.rows[1].summary).toContain("0 ppm");
    expect(batch.items.map((x) => x.entry.at)).toEqual([
      "2025-12-15T01:20:00+08:00",
      "2025-12-15T01:20:00+08:00",
    ]);
    expect(batch.items.map((x) => x.entry.id)).toEqual(review(edited).items.map((x) => x.entry.id));
    expect(batch.items[0].entry.id).not.toBe(batch.items[1].entry.id);
    expect(batch.items[1].entry).toMatchObject({
      site: "hualien",
      pond: "T02",
      cycleId: "b",
      version: 8,
    });
    expect(edited.rows[first.code].values).toEqual({ ph: "７．８" });
  });
  it("清空最後一格後整池略過，清除再重建會產生新識別碼", () => {
    const draft = editCell(edited, first, "ph", "");
    expect(review(draft).items.map((x) => x.entry.pond)).toEqual(["T02"]);
    expect(review(removeRow(draft, second.code)).items).toEqual([]);
    expect(editCell(draft, first, "ph", "7").rows[first.code].entry.id).not.toBe(
      edited.rows[first.code].entry.id,
    );
  });
  it("安南與花蓮蓄養只收水質，安南不收日料", () => {
    const holding: Pond = { ...first, site: "annan", status: "holding" };
    const source = { ...board, ponds: [holding] };
    expect(eligible(holding, "water")).toBe(true);
    expect(eligible({ ...first, status: "holding" }, "feed")).toBe(false);
    expect(eligible({ ...holding, status: "active" }, "feed")).toBe(false);
    expect(eligible({ ...first, cycleId: undefined }, "water")).toBe(false);
    const batch = reviewRound(
      source,
      "annan",
      "water",
      editCell(blank, holding, "color", " 淡綠 "),
      now,
    );
    expect(batch.items[0].water).toEqual({ kind: "routine", color: "淡綠" });
    expect(
      reviewRound(source, "annan", "feed", editCell(blank, holding, "stopped", "yes"), now).items,
    ).toEqual([]);
  });
  it.each([
    ["池期更新", { ...first, cycleId: "new" }],
    ["同池新版本", { ...first, version: first.version + 1 }],
    ["空池", { ...first, status: "empty" as const }],
    ["停用", { ...first, status: "disabled" as const }],
    ["其他場", { ...first, site: "annan" as const }],
    ["池位已移除", undefined],
  ] as const)("%s 時不能將舊草稿套用於新資料，也不送出剩餘列", (_, current) => {
    const source = { ...board, ponds: current ? [current, second] : [second] };
    const draft = editCell(edited, current ?? first, "kh", "20");
    const result = review(draft, source);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({ locked: true, code: "T01" });
    expect(result.items).toEqual([]);
    expect(review(removeRow(draft, "T01"), source).items).toHaveLength(1);
  });
  it.each(["", "2025-02-30T02:00", "2025-11-30T23:59", "2025-12-15T01:21"])(
    "拒絕未填、無效、跨池期及未來時間 %s",
    (when) => {
      expect(review({ ...edited, when }).items).toEqual([]);
    },
  );
  it.each([
    ["ph", "14.1"],
    ["oxygen", "-1"],
    ["temperature", "61"],
    ["nitrite", "1e6"],
    ["tan", "NaN"],
    ["phMin", "5"],
    ["kh", "0x02"],
    ["color", "x".repeat(81)],
  ] as const)("任一欄不合法便擋下整批 %s %s", (key, value) => {
    const result = review(editCell(edited, second, key, value));
    expect(result.items).toEqual([]);
    expect(result.rows[1].problem?.error).toBeTruthy();
  });
  it("單點與區間互斥、區間須完整並依序，可記錄零下限", () => {
    const low = editCell(blank, second, "phMin", "0");
    const both = editCell(low, second, "phMax", "8");
    expect(review(low).items).toEqual([]);
    expect(review(editCell(both, second, "phMin", "9")).items).toEqual([]);
    expect(review(editCell(both, second, "ph", "8")).items).toEqual([]);
    expect(review(both).items[0].water).toEqual({ kind: "routine", phMin: 0, phMax: 8 });
  });
});

describe("花蓮日投餵", () => {
  const feed = editCell(
    editCell(editCell(blank, first, "code", " S1 "), first, "offered", "0"),
    second,
    "stopped",
    "yes",
  );
  const daily = (draft: Draft, source = board) =>
    reviewRound(source, "hualien", "feed", draft, now);
  it("實投 0 g 和確認停餌保持不同語意", () => {
    expect(daily(feed).items.map((x) => x.feed)).toEqual([
      { mode: "daily", lines: [{ code: "S1", unit: "g", offered: 0 }] },
      { mode: "daily", stopped: true },
    ]);
  });
  it("按台北作業日阻擋已登記的池，其他日期交由伺服器核對", () => {
    const source = { ...board, ponds: [{ ...first, todayFeeds: 1 }, second] };
    expect(daily(feed, source).items).toEqual([]);
    expect(daily({ ...feed, when: "2025-12-14T23:59" }, source).items).toHaveLength(2);
  });
  it.each([
    ["code", ""],
    ["code", "S1＋S2"],
    ["offered", ""],
    ["offered", "-2"],
    ["stopped", "yes"],
  ] as const)("阻擋混料、缺值或矛盾的停餌 %s %s", (key, value) => {
    expect(daily(editCell(feed, first, key, value)).items).toEqual([]);
  });
});

it("巡池表以池號和欄名標示，數字欄提供小數鍵盤，舊版本與當日已填的池不可編輯", () => {
  const grid = {
    ponds: [
      { ...first, version: 10 },
      { ...second, todayFeeds: 1 },
    ],
    draft: edited,
    boardTime: board.now,
    edit: () => {},
    clear: () => {},
  };
  const water = renderToStaticMarkup(
    <RoundGrid {...grid} columns={groups.hualien[0]} mode="water" />,
  );
  expect(water).toContain('aria-label="T01 pH"');
  expect(water).toContain('inputMode="decimal"');
  expect(water).toContain('value="0"');
  expect(water.match(/disabled=""/g)).toHaveLength(groups.hualien[0].length);
  const feed = renderToStaticMarkup(
    <RoundGrid {...grid} draft={blank} columns={feedCells} mode="feed" />,
  );
  expect(feed).toContain("當日已登記");
  expect(feed.match(/disabled=""/g)).toHaveLength(feedCells.length);
});
