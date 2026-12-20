import { plan } from "./projection";

export type PlanSite = "annan" | "hualien";

/** Schematic coordinates are centres. Physical areas must come from the farm register. */
export interface PondSlot {
  code: string;
  zone: string;
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}

export const planViewBox = plan.viewBox;

const round = (code: string, zone: string, x: number, y: number, radius = 32): PondSlot => ({
  code,
  zone,
  x,
  y,
  radius,
  width: radius * 2,
  height: radius * 2,
});

const row = (length: number, slot: (i: number) => PondSlot) =>
  Array.from({ length }, (_, i) => slot(i));

// 2026-12-17 floor plan. The filter between NR4-2 and NR4-3 is equipment.
// Keep the corridor's numbering, the gaps at SP3/SP4, and the two raceways.
const annan: PondSlot[] = [
  ...[6, 5, 4, 3, 2, 1].flatMap((level, i) =>
    row(3, (j) => round(`NR${3 - j}-${level}`, "育成後期區", 82 + j * 139, 169 + i * 74)),
  ),
  ...row(5, (i) => round(`LR${10 - i}`, "預苗區", 667 + i * 74, 150)),
  ...row(5, (i) => round(`LR${5 - i}`, "預苗區", 483 + i * 74, 324)),
  ...row(5, (i) => round(`SP${9 - i}`, "產卵室", 644, 400 + i * 55, 24)),
  round("SP2", "產卵室", 832, 510, 24),
  round("SP1", "產卵室", 832, 565, 24),
  ...[6, 5, 4, 3, 2, 1].flatMap((level, i) =>
    row(2, (j) => round(`MT${2 - j}-${level}`, "肥育區", 1050 + j * 193, 220 + i * 74)),
  ),
  round("M4", "催熟區", 1384, 208, 84),
  round("M2", "催熟區", 1666, 208, 84),
  round("M3", "催熟區", 1384, 410, 84),
  round("M1", "催熟區", 1666, 410, 84),
  ...[394, 468, 616, 690].map((x, i) => round(`NR4-${i + 1}`, "半肥育區", x, 711)),
  round("NR4-12", "育成前期區", 75, 764, 35),
  ...[11, 5, 6, 7].map((n, i) => round(`NR4-${n}`, "育成前期區", 787 + i * 70, 830, 31)),
  ...row(3, (i) => round(`NR4-${8 + i}`, "育成前期區", 1124 + i * 70, 830, 31)),
  { code: "NR4-13", zone: "育成前期區", x: 1650, y: 821, width: 171, height: 56, radius: 6 },
  ...row(2, (i) => ({
    code: `RW${i + 1}`,
    zone: "RW 區",
    x: 772,
    y: 981 + i * 231,
    width: 786,
    height: 157,
    radius: 9,
  })),
  ...row(4, (i) => round(`D${5 - i}`, "檢疫室", 1575, 1117 + i * 55, 24)),
  round("D6", "檢疫室", 1631, 1117, 24),
  round("D1", "檢疫室", 1631, 1282, 24),
];

// Hualien's four unnumbered reservoirs are landmarks, never stocking destinations.
const hualien: PondSlot[] = [
  ...[268, 452, 661, 845].flatMap((y, i) =>
    (i < 2 ? ["C", "B", "A"] : ["F", "E", "D"]).map((letter, j) =>
      round(`12${letter}-${1 + (i % 2)}`, "十二池區", 205 + j * 180, y, 78),
    ),
  ),
  round("2-1", "二池區", 1480, 351, 80),
  round("2-2", "二池區", 1660, 351, 80),
  ...row(6, (i) => round(`6-${6 - i}`, "六池區", 136 + i * 134, 1217, 56)),
];

export const pondLayout: Record<PlanSite, readonly PondSlot[]> = { annan, hualien };

export function pondCodes(site: PlanSite): string[] {
  return pondLayout[site].map(({ code }) => code);
}

/** Search outward from the boundary, favoring ponds in the same lane. */
export function adjacentPond(site: PlanSite, from: PondSlot, key: string) {
  const slots = pondLayout[site];
  if (key === "Home") return slots[0];
  if (key === "End") return slots.at(-1);
  const horizontal = key === "ArrowLeft" || key === "ArrowRight";
  const direction = key === "ArrowLeft" || key === "ArrowUp" ? -1 : 1;
  const edge = (horizontal ? from.width : from.height) / 2;
  const span = (horizontal ? from.height : from.width) / 2;
  let best: PondSlot | undefined;
  let score = Infinity;
  for (const pond of slots) {
    const dx = pond.x - from.x;
    const dy = pond.y - from.y;
    const forward = (horizontal ? dx : dy) * direction - edge;
    const sideways = Math.abs(horizontal ? dy : dx);
    if (forward <= 0 || sideways > forward + span) continue;
    const distance = forward + 2 * sideways;
    if (distance < score) {
      best = pond;
      score = distance;
    }
  }
  return best;
}
