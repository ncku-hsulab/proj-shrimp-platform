import type { Detail } from "@/api/types";
import type { Cell } from "@/lib/download";

export type FieldNotes = Pick<Detail, "individualMonths" | "checklists">;
export function residual(flag?: string) {
  return flag === "yes" ? "有" : flag === "no" ? "無" : undefined;
}
export const weightBasis =
  "同一個體在該池期每月只採最後一次實秤觀測，未秤不計。這項均重不併入全池抽樣或 FCR。";
export const checkBasis = "同日巡檢逐筆保留。死亡為現場觀察，未扣庫存。未確認的記號保留於備註。";
export function notesSheets({
  individualMonths,
  checklists,
}: FieldNotes): { name: string; rows: Cell[][] }[] {
  const result: { name: string; rows: Cell[][] }[] = [];
  if (individualMonths?.length)
    result.push({
      name: "逐尾秤重月統計",
      rows: [
        [
          "月份",
          "實秤個體數",
          "觀測筆數",
          "複秤筆數",
          "採用最早日期",
          "採用最晚日期",
          "均重 g/尾",
          "最小 g",
          "最大 g",
          "計算方式",
        ],
        ...individualMonths.map((m) => [
          m.month,
          m.individuals,
          m.readings,
          m.readings - m.individuals,
          m.firstDate,
          m.lastDate,
          m.meanWeightG,
          m.minWeightG,
          m.maxWeightG,
          weightBasis,
        ]),
      ],
    });
  if (checklists?.length)
    result.push({
      name: checklists.every((r) => r.paperId) ? "巡檢紙單" : "肥育巡檢",
      rows: [
        [
          "觀測時間",
          "在池",
          "母蝦",
          "公蝦",
          "脫殼",
          "死亡觀察（未扣庫存）",
          "殘餌 M",
          "殘餌 K",
          "備註",
          "紙單編號",
          "列號",
          "作業編號",
        ],
        ...checklists.map(({ at, id, paperId, reading: r }) => [
          at,
          r.count,
          r.femaleCount,
          r.maleCount,
          r.molts,
          r.deaths,
          residual(r.residualM),
          residual(r.residualK),
          r.note,
          paperId,
          paperId ? r.index + 1 : undefined,
          id,
        ]),
      ],
    });
  return result;
}
