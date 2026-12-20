import type { Cell } from "@/lib/download";
import { monthCsv } from "@/features/month/summary";
import { sexNames, sites, waterKinds } from "@/lib/farm";
import { eventRows, feedRows, journalRows, labRows, checkRows } from "./eventRows";
import { notesSheets } from "./fieldNotes";
import { movementRows } from "./movementRows";
import type { Report } from "./snapshot";

export { loadReport } from "./snapshot";

type Sheet = { name: string; rows: Cell[][] };

function fcrRows({ metrics: m, month }: Report): Cell[][] {
  const basis = m.fcrBasis;
  const prev = basis?.previous;
  const curr = basis?.current;
  return [
    [
      "月份",
      "上月末次秤重日",
      "上月均重 g/尾",
      "上月尾數推估日",
      "上月推估尾數",
      "上月估計總重 g",
      "本月末次秤重日",
      "本月均重 g/尾",
      "本月尾數推估日",
      "本月推估尾數",
      "本月估計總重 g",
      "起日（不含）",
      "迄日（含）",
      "區間實投 g",
      "區間增重 g",
      "完整日數",
      "不完整日數",
      "FCR 缺日",
      "FCR",
      "說明",
    ],
    [
      month,
      prev?.lastWeightDate,
      prev?.meanWeightG,
      prev?.estimateDate,
      prev?.estimatedCount,
      prev?.biomassG,
      curr?.lastWeightDate,
      curr?.meanWeightG,
      curr?.estimateDate,
      curr?.estimatedCount,
      curr?.biomassG,
      m.fcrStart,
      m.fcrEnd,
      basis?.offeredG,
      basis?.gainG,
      basis?.completeDays,
      basis?.incompleteDays,
      m.fcrMissingDays,
      m.fcr,
      m.fcrReason,
    ],
  ];
}

export function reportSheets(report: Report): Sheet[] {
  const { metrics: m, period, site, pond, month, demo, events } = report;
  const byId = new Map(events.map((e) => [e.id, e]));
  // The chronological ledger preserves the server's stable tie-break for
  // simultaneous sensor/manual readings. Timestamps alone are not unique.
  const readings = events.filter((e) => e.data.observation?.water);
  const batches = new Map<string, string>();
  for (const b of report.batches) if (b.id) batches.set(b.id, b.name);
  const sheets: Sheet[] = [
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
          "清池原因",
          "有效作業筆數",
          "秤重日數",
          "投料登記日數",
          "缺實投項",
          "另有非重量單位",
          "原訂 g",
          "殘餌 g",
          "扣殘餌後 g",
          "最新均重 g/尾",
          "推估尾數",
          "推估日",
        ],
        [
          demo,
          sites[site],
          pond,
          period.id,
          period.openedAt,
          period.closedAt,
          month || "整期",
          report.sourceTime,
          report.revision,
          m.offeredG,
          m.latestAdg,
          m.fcr,
          m.fcrMissingDays,
          m.fcrReason,
          period.reason,
          events.length,
          m.sampleDays,
          m.recordedDays,
          m.missingOffers,
          m.otherUnits,
          m.plannedG,
          m.residualG,
          m.consumedG,
          m.latestWeightG,
          m.estimatedCount,
          m.estimateDate,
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
          "發生時間",
          "樣本總重 g",
          "樣本尾數",
          "料號",
          "批次編號",
          "備註",
        ],
        ...m.growth.map((g) => {
          const event = byId.get(g.id);
          const sample = event?.data.observation?.sample;
          return [
            g.date,
            g.id,
            g.batchId ? (batches.get(g.batchId) ?? g.batchId) : "整池",
            sexNames[g.sex],
            g.weightG,
            g.adg,
            g.estimatedCount,
            g.previousDate,
            g.stockChanged,
            event?.at,
            sample?.totalWeightG,
            sample?.sampleCount,
            sample?.feedCode,
            g.batchId,
            event?.note,
          ];
        }),
      ],
    },
    {
      name: "每日投料",
      rows: [
        [
          "作業日",
          "餐數",
          "停餌",
          "原訂 g",
          "實投 g",
          "殘餌 g",
          "缺實投項",
          "另有非重量單位",
          "扣殘餌後 g",
        ],
        ...m.feeding.map((f) => [
          f.date,
          f.meals || null,
          f.stopped,
          f.plannedG,
          f.offeredG,
          f.residualG,
          f.missingOffers,
          f.otherUnits,
          f.consumedG,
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
          "量測類別",
          "作業編號",
          "來源",
          "備註",
        ],
        ...report.water.map(({ at, data: w }, index) => {
          const event = readings[index]?.at === at ? readings[index] : undefined;
          return [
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
            waterKinds[w.kind],
            event?.id,
            event?.source,
            event?.note,
          ];
        }),
      ],
    },
  ];
  if (month) sheets.push({ name: "FCR 核對", rows: fcrRows(report) });
  if (report.monthClose)
    sheets.push({ name: "本池月結", rows: monthCsv(report.monthClose, demo, batches) });
  const supplemental: Sheet[] = [
    ...notesSheets(report),
    { name: "投料品項", rows: feedRows(events) },
    { name: "池誌與月記", rows: journalRows(events) },
    { name: "送檢紀錄", rows: labRows(events) },
    { name: "鏡檢紀錄", rows: checkRows(events) },
    { name: "群體流向與收成", rows: movementRows(report) },
    {
      name: "批次資料",
      rows: [
        [
          "批次編號",
          "批次",
          "家系",
          "代數",
          "基因",
          "母蝦眼標",
          "父系或公蝦眼標",
          "產卵日",
          "交配方式",
          "階段",
          "N5 尾數",
          "性別",
          "原始識別",
        ],
        ...report.batches.map((b) => [
          b.id,
          b.name,
          b.family,
          b.generation,
          b.genes,
          b.mother,
          b.father,
          b.spawnDate,
          b.method,
          b.stage,
          b.n5,
          b.sex ? sexNames[b.sex] : undefined,
          b.raw,
        ]),
      ],
    },
    { name: "作業明細", rows: eventRows(report, batches) },
  ];
  return sheets.concat(supplemental.filter((s) => s.rows.length > 1));
}

export function reportCsv(sheets: Sheet[]): Cell[][] {
  return sheets.flatMap((s, i) => (i ? [[], [s.name], ...s.rows] : s.rows));
}
