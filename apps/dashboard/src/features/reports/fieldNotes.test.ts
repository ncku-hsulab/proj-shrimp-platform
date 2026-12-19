import { it, expect } from "vitest";
import { notesSheets, weightBasis } from "./fieldNotes";
it("匯出因應有資料的表格，保留零值和紙單列號，未確認的記號不會變成無殘餌", () => {
  expect(notesSheets({})).toEqual([]);
  const [weights, checks] = notesSheets({
    individualMonths: [
      {
        month: "2026-06",
        readings: 6,
        individuals: 4,
        firstDate: "2026-06-01",
        lastDate: "2026-06-13",
        meanWeightG: 14.125,
        minWeightG: 10.5,
        maxWeightG: 16.8,
      },
    ],
    checklists: [
      {
        at: "2026-06-20T06:52:00+08:00",
        id: "E",
        paperId: "P",
        reading: {
          version: 3,
          index: 3,
          count: 15,
          molts: 0,
          deaths: 0,
          residualM: "no",
          note: "K 是 V",
        },
      },
    ],
  });
  expect(weights.rows[1]).toEqual([
    "2026-06",
    4,
    6,
    2,
    "2026-06-01",
    "2026-06-13",
    14.125,
    10.5,
    16.8,
    weightBasis,
  ]);
  expect(checks.rows[1]).toEqual([
    "2026-06-20T06:52:00+08:00",
    15,
    undefined,
    undefined,
    0,
    0,
    "無",
    undefined,
    "K 是 V",
    "P",
    4,
    "E",
  ]);
});
