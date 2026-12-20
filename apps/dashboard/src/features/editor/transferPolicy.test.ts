import { it, expect } from "vitest";
import { splitEvenly } from "./transferPolicy";

it("keeps the exact number of shrimp across ponds, including remainders", () => {
  expect(splitEvenly(101, 3)).toEqual([34, 34, 33]);
  expect(splitEvenly(350, 2)).toEqual([175, 175]);
});
it("avoids allocating fractional or empty shares", () => {
  expect(splitEvenly(1, 2)).toEqual([]);
  expect(splitEvenly(2.5, 2)).toEqual([]);
});
