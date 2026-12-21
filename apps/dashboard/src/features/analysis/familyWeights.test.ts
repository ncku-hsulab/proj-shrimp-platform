import { expect, it } from "vitest";
import { groupWeights, weightSeries } from "./familyWeights";
import { groupLineages, growthGroups } from "./lineage";
import type { Lineage } from "@/api/types";
function familyWeights(rows: Lineage[], family: string) {
  const group = growthGroups(groupLineages(rows, "family", ""), "family").find(
    (g) => g.kind === "家系" && g.title === family,
  );
  return group ? groupWeights(group.items) : [];
}

const day = "2026-01-01";
const a = {
  id: "a",
  family: "F",
  name: "A",
  genes: "",
  mother: "",
  source: "",
  pond: "P1",
  points: [{ day, grams: 10, totalWeightG: 20, sampleCount: 2 }],
};
const b = {
  ...a,
  id: "b",
  pond: "P2",
  points: [{ day, grams: 20, totalWeightG: 120, sampleCount: 6 }],
};
it("同日跨池合計樣本，排除其他家系及未登記", () => {
  expect(familyWeights([a, b, { ...a, family: "G" }], "F")[0]).toMatchObject({
    value: 17.5,
    method: "抽樣 8 尾",
    coverage: "2 池",
  });
  expect(familyWeights([{ ...a, family: "未登記" }], "未登記")).toEqual([]);
});
it("歷史均重先按池彙整，跨日不補值", () => {
  const rows = familyWeights(
    [
      a,
      b,
      {
        ...a,
        points: [
          { day: "2025-12-31", grams: 3 },
          { day, grams: 6 },
        ],
      },
    ],
    "F",
  );
  expect(rows.map((p) => p.value)).toEqual([3, 14]);
  expect(rows[1].method).toBe("各池等權");
});
it("缺池號時不把所有未知池位合併為同一池", () => {
  expect(
    familyWeights(
      [
        a,
        {
          ...b,
          pond: "",
          points: [
            { day, grams: 5 },
            { day, grams: 6 },
          ],
        },
      ],
      "F",
    )[0],
  ).toMatchObject({ value: 7, method: "紀錄等權" });
});

it("同批公母與未分性別秤重各自成線，不能重複計入合計", () => {
  const lines = weightSeries([
    {
      ...a,
      points: [...a.points, { day, grams: 12, sex: "female" }, { day, grams: 7, sex: "male" }],
    },
  ]);
  expect(lines.map((line) => [line.sex, line.points[0].value])).toEqual([
    ["mixed", 10],
    ["female", 12],
    ["male", 7],
  ]);
});
