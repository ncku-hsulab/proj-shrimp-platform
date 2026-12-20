import type { Material } from "@/api/types";
import type { Site } from "@/api/client";

export const categories = {
  feed: "配合飼料",
  fresh: "生餌",
  live: "活餌",
  additive: "添加劑",
  carbon: "碳源",
} satisfies Record<Material["category"], string>;
export const materialUnits: Material["unit"][] = ["g", "kg", "mL", "L", "尾", "隻", "顆", "塊"];
export function isAdditive(m: Pick<Material, "category">) {
  return m.category === "additive" || m.category === "carbon";
}
export function unitsFor(unit?: Material["unit"]) {
  if (!unit) return materialUnits;
  if (unit === "g" || unit === "kg") return ["g", "kg"] as const;
  if (unit === "L" || unit === "mL") return ["mL", "L"] as const;
  return [unit];
}
export function blankMaterial(site: Site, category: Material["category"] = "feed"): Material {
  return {
    id: crypto.randomUUID(),
    version: 0,
    site,
    category,
    code: "",
    name: "",
    unit: "g",
    active: true,
  };
}
export const sameCode = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();
