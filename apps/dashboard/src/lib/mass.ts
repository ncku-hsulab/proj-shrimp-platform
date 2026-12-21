import { fmt } from "./farm";

// Larvae weigh a few milligrams. Two decimals of a gram would print 0.00 and
// read as a missing or zero weight.
export function massParts(grams: number): { value: string; unit: "g" | "mg" } {
  return grams > 0 && grams < 0.1
    ? { value: fmt(grams * 1000, grams < 0.001 ? 2 : 1), unit: "mg" }
    : { value: grams.toFixed(2), unit: "g" };
}

// For columns headed in grams. The unit appears only where it differs.
export function massInGrams(grams: number) {
  const { value, unit } = massParts(grams);
  return unit === "g" ? value : value + " mg";
}
export function mass(grams: number) {
  const { value, unit } = massParts(grams);
  return value + " " + unit;
}
