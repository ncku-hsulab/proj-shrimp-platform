import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";
import type { Batch, Event } from "@/api/types";
import { csv } from "@/lib/download";
import { EntryPreview } from "./EntryPreview";
import { Hit } from "./EntryText";
import {
  changeSelection,
  eventCsvRows,
  literalMatches,
  matchContext,
  selectedEvents,
} from "./ledger";

const time = "2028-02-28T15:37:32+08:00";
const sample: Event = {
  site: "annan",
  pond: "NR2-3",
  cycleId: "c01",
  batchId: "b1",
  actor: "合成班",
  source: "manual",
  at: time,
  recorded: time,
  kind: "sample",
  summary: "抽樣 2 尾",
  id: "e1",
  data: { observation: { sample: { totalWeightG: 24, sampleCount: 2 } } },
};
const water: Event = {
  ...sample,
  kind: "water",
  batchId: undefined,
  id: "e2",
  summary: "TAN 0",
  data: { observation: { water: { kind: "routine", tan: 0 } } },
};
const batch: Batch = { id: "b1", name: "試驗 [A] 組", family: "測試家系 6" };
describe("文字命中", () => {
  it("符合後端 ASCII 大小寫規則，保留標點與原文，不把查詢視為正規表示式", () => {
    expect(literalMatches("aAaA", " aa ")).toEqual([0, 2]);
    expect(literalMatches("池誌 A B", " ")).toEqual([]);
    expect(literalMatches("Ä", "ä")).toEqual([]);
    expect(literalMatches("TAN 0 [.]", "[.]")).toEqual([6]);
    const html = renderToStaticMarkup(<Hit text={"<label> NR2-3 nr2-3"} search=" nR2-3 " />);
    expect(html).toBe("&lt;label&gt; <mark>NR2-3</mark> <mark>nr2-3</mark>");
  });
  it("命中備註、家系、批次、登記人、長文字，都能在可見欄位辨識", () => {
    expect(matchContext(sample, batch, "家系")).toBe(batch.family);
    expect(matchContext(sample, batch, "[a]")).toBe(batch.name);
    expect(matchContext(sample, batch, "合成")).toBe(sample.actor);
    expect(matchContext(sample, batch, "")).toBe(batch.name);
    const log = { ...sample, note: "詳細備註很長".repeat(20) + "🌊".repeat(6) + "R-9 查核" };
    expect(matchContext(log, batch, "r-9")).toBe("…🌊🌊🌊🌊🌊R-9 查核");
  });
});

describe("勾選匯出", () => {
  it("保留勾選快照，以現在的結果順序匯出，忽略移除、重複及未選的紀錄", () => {
    const initial = new Set([water.id, "old"]);
    const selected = changeSelection(initial, sample.id, true);
    const changed = { ...sample, note: "已核對" };
    expect(initial.has(sample.id)).toBe(false);
    expect(selectedEvents([changed, water, sample, { ...sample, id: "other" }], selected)).toEqual([
      changed,
      water,
    ]);
    expect(selectedEvents([changed, water], changeSelection(selected, sample.id, false))).toEqual([
      water,
    ]);
    expect(selectedEvents([sample, water], new Set())).toEqual([]);
  });
  it("選取與篩選共用原有 CSV 欄位，保留零、修訂鏈、批次與試算表安全轉義", () => {
    const corrected = {
      ...water,
      paperId: "form",
      paperIndex: 0,
      actor: "=試驗",
      supersedes: "原單",
      note: "換行\n已核對",
    };
    const output = eventCsvRows([sample, corrected], new Map([["b1", batch]]));
    expect(output).toHaveLength(3);
    expect(output[0]).toHaveLength(15);
    expect(output[1][4]).toBe(batch.name);
    expect(output[1][5]).toContain("均重 12 g／尾");
    expect(output[2][5]).toContain("總氨氮 TAN ppm 0");
    expect(output[2].slice(9, 13)).toEqual(["e2", "c01", "原單", undefined]);
    expect(output[2].slice(13)).toEqual(["form", 1]);
    expect(csv(output)).toContain('"\'=試驗"');
  });
});

it("預覽使用同一事件的資料與發生秒數，保留未測和實測零的區別", () => {
  const html = renderToStaticMarkup(
    <EntryPreview
      visible
      event={{ ...water, replacedBy: "e3" }}
      search="nr2-3"
      pinned={false}
      toggle={() => {}}
      close={() => {}}
      open={() => {}}
    />,
  );
  expect(html).toContain("2028-02-28 15:37:32");
  expect(html).toContain("已更正");
  expect(html).toContain("<mark>NR2-3</mark>");
  expect(html).toContain("總氨氮 TAN ppm</dt><dd>0");
  expect(html).not.toContain("溶氧");
  expect(html).toContain("開啟完整紀錄");
});
