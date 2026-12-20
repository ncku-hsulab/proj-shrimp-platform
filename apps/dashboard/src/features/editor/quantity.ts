import { sameCode, unitsFor } from "@/features/materials/catalog";
import type { Material } from "@/api/types";
import type { Fields } from "./draft";
import { units } from "./draft";

export const amountFields = ["offered", "planned", "residual", "amount"];
export const hasAmounts = (row: Fields) => amountFields.some((k) => !!row[k]) || !!row.residualSeen;
export const availableUnits = (row: Fields) =>
  row.materialId ? unitsFor(row.unit as Material["unit"]) : Object.keys(units);

export function quantityStep(unit: string) {
  return unit === "kg" || unit === "L" ? 0.1 : 1;
}

// A lot identifies one product. Never carry it across a switch, even when
// keeping the numeric dose. Until confirmation the current row stays intact.
export function reviewPortionChange(row: Fields, patch: Fields, additive: boolean) {
  // The manual feed field also sends a code on every keystroke. A catalog
  // choice (including leaving the catalog) supplies a unit along with it.
  const replacing =
    !!row.code?.trim() &&
    patch.code !== undefined &&
    !!(row.materialId || patch.materialId || patch.unit) &&
    (row.materialId && patch.materialId
      ? row.materialId !== patch.materialId
      : !sameCode(row.code, patch.code));
  const clearLot = additive && replacing && !!patch.code?.trim() && !!row.lot?.trim();
  // A first product can supply a different unit for an already typed number.
  const unitChange = patch.unit !== undefined && patch.unit !== row.unit;
  const reviewAmounts = hasAmounts(row) && (replacing || unitChange);
  if (!clearLot && !reviewAmounts) return;
  return { patch: clearLot ? { ...patch, lot: "" } : patch, clearLot, reviewAmounts };
}

export function clearedAmounts(row: Fields) {
  const changes: Fields = {};
  for (const key of [...amountFields, "residualSeen"]) {
    if (key in row) changes[key] = "";
  }
  return changes;
}
