import type { Board, Detail, Pond } from "@/api/types";
import type { Cell } from "@/lib/download";
import { getBatch, sexNames, sites } from "@/lib/farm";

export function reportSheets(
  d: Detail,
  b: Board,
  p: Pond,
  month: string,
  demo: boolean,
): { name: string; rows: Cell[][] }[] {
  const m = d.metrics;
  const cycle = d.cycles.find((c) => c.id === d.current);
  return [
    {
      name: "池期摘要",
      rows: [
        [
          "示範資料",
          "場別",
          "池號",
          "池期編號",
          "開養",
          "清池",
          "月份",
          "資料更新（台北）",
          "版本",
          "實投 g",
          "日增重 g/日",
          "FCR",
          "FCR 缺日",
          "說明",
        ],
        [
          demo,
          sites[p.site],
          p.code,
          d.current,
          cycle?.openedAt,
          cycle?.closedAt,
          month || "整期",
          b.now,
          b.revision,
          m.offeredG,
          m.latestAdg,
          m.fcr,
          m.fcrMissingDays,
          m.fcrReason,
        ],
      ],
    },
    {
      name: "抽樣秤重",
      rows: [
        [
          "秤重日",
          "作業編號",
          "批次",
          "性別",
          "均重 g/尾",
          "日增重 g/日",
          "推估尾數",
          "前次",
          "存量異動",
        ],
        ...m.growth.map((g) => [
          g.date,
          g.id,
          getBatch(b, g.batchId)?.name ?? "整池",
          sexNames[g.sex],
          g.weightG,
          g.adg,
          g.estimatedCount,
          g.previousDate,
          g.stockChanged,
        ]),
      ],
    },
    {
      name: "每日投料",
      rows: [
        ["作業日", "餐數", "停餌", "原訂 g", "實投 g", "殘餌 g", "缺實投項", "另有非重量單位"],
        ...m.feeding.map((f) => [
          f.date,
          f.meals || null,
          f.stopped,
          f.plannedG,
          f.offeredG,
          f.residualG,
          f.missingOffers,
          f.otherUnits,
        ]),
      ],
    },
    {
      name: "水質紀錄",
      rows: [
        [
          "量測時間",
          "溫度 °C",
          "溶氧 mg/L",
          "pH",
          "鹽度 ppt",
          "水色",
          "pH 下限",
          "pH 上限",
          "KH mg/L",
          "TAN ppm",
          "亞硝酸 ppm",
          "鈣離子 mg/L",
          "弧菌數 CFU/mL",
          "總生菌數 CFU/mL",
        ],
        ...d.water.map(({ at, data: w }) => [
          at,
          w.temperature,
          w.oxygen,
          w.ph,
          w.salinity,
          w.color,
          w.phMin,
          w.phMax,
          w.kh,
          w.tan,
          w.nitrite,
          w.calcium,
          w.vibrio,
          w.tbc,
        ]),
      ],
    },
  ];
}
