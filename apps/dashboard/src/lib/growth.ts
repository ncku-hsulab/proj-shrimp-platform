import type { Board, GrowthPoint } from "@/api/types";
import { getBatch, sexNames } from "./farm";

export function growthLabel(board: Board, g: GrowthPoint) {
  return (
    (g.batchId ? (getBatch(board, g.batchId)?.name ?? "未對應批次") : "整池") +
    " · " +
    sexNames[g.sex]
  );
}

// Never join distinct batches or male/female samples with one growth line.
export function growthSeries(board: Board, rows: GrowthPoint[]) {
  const groups = new Map<string, GrowthPoint[]>();
  for (const g of rows) {
    const key = (g.batchId ?? "pond") + "_" + g.sex;
    const group = groups.get(key);
    if (group) group.push(g);
    else groups.set(key, [g]);
  }
  return Array.from(groups.values(), (points) => ({
    name: growthLabel(board, points[0]),
    points: points.map((g) => ({
      date: g.date,
      value: g.weightG ?? null,
      note: g.stockChanged ? "期間有尾數異動" : undefined,
    })),
  }));
}
