import { expect, it } from "vitest";
import { ageIndex, preferredAge, rankedFamilies } from "./ageData";
import { batchIdentity } from "./batchLabel";
import { compareBatches } from "./comparison";
import { growthGroups } from "./lineage";

const row = {
  name: "A_20240228",
  id: "a",
  mother: "A",
  family: "F",
  genes: "",
  source: "",
  pond: "P1",
  points: [{ day: "2024-03-01", grams: 4 }],
};
it("閏年跨日先算批次跨池均重，再由每批等權比較同日齡家系", () => {
  const rows = [
    row,
    { ...row, pond: "P2", points: [{ day: "2024-03-01", grams: 8 }] },
    { ...row, name: "B_20240501", points: [{ day: "2024-05-03", grams: 12 }] },
    {
      ...row,
      family: "G",
      name: "C_20240401",
      points: [
        { day: "2024-04-03", grams: 10 },
        { day: "2024-04-04", grams: 30 },
      ],
    },
  ];
  const days = ageIndex(rows).bySex.mixed;
  expect(preferredAge(days, "F")).toBe(2);
  expect(rankedFamilies(days.get(2)!).map((r) => [r.name, r.mean, r.samples.length])).toEqual([
    ["G", 10, 1],
    ["F", 9, 2],
  ]);
  expect(days.get(3)?.has("F")).toBe(false);
});
it("現場以孵化日為準，無孵化不採產卵日；歷史來源日期不採放苗日", () => {
  const live = { ...row, batchId: "a" };
  expect(batchIdentity(live).birth).toBeUndefined();
  expect(batchIdentity({ ...live, hatchedDay: "2024-02-29" }).birth).toBe("2024-02-29");
  expect(
    batchIdentity({
      ...row,
      sourceName: "P · 2024-03-01 放苗",
      name: "2024-03-01 放苗",
      mother: "A_20240228",
    }).birth,
  ).toBe("2024-02-28");
  const data = ageIndex([
    live,
    { ...row, name: "B_20240302" },
    { ...row, family: "" },
    { ...row, name: "D_20240301", points: [{ day: "2024-03-01", grams: 0, sex: "male" }] },
  ]);
  expect(data).toMatchObject({ missingBirth: 1, invalid: 1, missingFamily: 1 });
  expect(data.bySex.male.get(0)?.get("F")?.[0].value).toBe(0);
  expect(data.bySex.mixed.size).toBe(0);
});
it("日齡刻度取最老日齡，與首測日期無關", () => {
  const d = compareBatches(
    growthGroups([["F", [row, { ...row, name: "B_20240201" }]]], "family")[0].batches!,
  );
  expect(d.maxAge / 86400000).toBe(29);
  expect(d.duration).toBe(0);
});
