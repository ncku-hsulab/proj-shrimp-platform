import type { Board, MonthReport, MonthRow } from "@/api/types";
import { norm, sites } from "@/lib/farm";
import type { Cell } from "@/lib/download";

export const statuses = { active: "養殖中", holding: "蓄養中", closed: "已封存" };
export const views = [
  { value: "growth", label: "投料與成長" },
  { value: "stock", label: "尾數對帳" },
  { value: "coverage", label: "資料覆蓋" },
] as const;
export type View = (typeof views)[number]["value"];

export function allPonds(rows: MonthRow[]) {
  let closing = 0,
    harvested = 0,
    water = 0,
    archived = 0,
    feed: number | undefined;
  const ponds = new Set<string>();
  for (const row of rows) {
    ponds.add(row.pond);
    closing += row.closingCount;
    harvested += row.harvested;
    water += row.waterCount;
    if (row.status === "closed") archived++;
    if (row.offeredG !== undefined) feed = (feed ?? 0) + row.offeredG;
  }
  return { ponds: ponds.size, archived, closing, harvested, water, feed };
}

export function batchLabels(board: Board) {
  const labels = new Map<string, string>();
  for (const b of board.batches) if (b.id) labels.set(b.id, b.name);
  return labels;
}

export function names(row: MonthRow, batches: Map<string, string>) {
  return row.batchIds.map((id) => batches.get(id) ?? id).join("、");
}

export function matches(
  row: MonthRow,
  site: MonthReport["site"],
  filter: string,
  search: string,
  batches: Map<string, string>,
) {
  if (filter === "gap") {
    if (!row.missingFeedDays && !row.missingOffers) return false;
  } else if (filter && row.status !== filter) return false;
  const q = norm(search.trim());
  return (
    !q ||
    norm(row.pond, site).includes(norm(search, site)) ||
    norm(row.zone).includes(q) ||
    norm(names(row, batches)).includes(q)
  );
}

// Each row carries its own keys and cutoff. Repeated pond codes are separate
// cycles and must not be collapsed by a spreadsheet pivot or downstream import.
export function monthCsv(
  report: MonthReport,
  demo: boolean,
  batches: Map<string, string>,
): Cell[][] {
  return [
    [
      "示範資料",
      "場別",
      "月份",
      "資料截至（台北）",
      "產生時間（台北）",
      "版本",
      "池號",
      "區域",
      "池期 ID",
      "開養時間",
      "清池時間",
      "截止池況",
      "批次 ID",
      "批次名",
      "月初尾數",
      "新放養",
      "場內移入",
      "場內移出",
      "跨場寄出",
      "跨場實收",
      "減損",
      "種蝦移除",
      "收成尾數",
      "期末帳列尾數",
      "在養作業日",
      "已記投料日",
      "確認停餌日",
      "缺投料日",
      "未填實投項",
      "另含非重量單位",
      "已知實投 g",
      "投料說明",
      "水質筆數",
      "感測器水質筆數",
      "秤重日",
      "最近均重 g/尾",
      "最近日增重 g/日",
      "全池推估尾數",
      "推估日",
      "FCR",
      "FCR 起日（不含）",
      "FCR 迄日（含）",
      "FCR 缺日",
      "FCR 說明",
    ],
    ...report.rows.map((r) => [
      demo,
      sites[report.site],
      report.month,
      report.asOf,
      report.generatedAt,
      report.revision,
      r.pond,
      r.zone,
      r.cycle.id,
      r.cycle.openedAt,
      r.cycle.closedAt,
      statuses[r.status],
      r.batchIds.join("、"),
      names(r, batches),
      r.openingCount,
      r.stocked,
      r.movedIn,
      r.movedOut,
      r.sent,
      r.received,
      r.lost,
      r.retired,
      r.harvested,
      r.closingCount,
      r.activeDays,
      r.feedDays,
      r.stoppedDays,
      r.missingFeedDays,
      r.missingOffers,
      r.otherUnits,
      r.offeredG,
      r.feedReason,
      r.waterCount,
      r.sensorWaterCount,
      r.sampleDays,
      r.latestWeightG,
      r.latestAdg,
      r.estimatedCount,
      r.estimateDate,
      r.fcr,
      r.fcrStart,
      r.fcrEnd,
      r.fcrMissingDays,
      r.fcrReason,
    ]),
  ];
}

export function monthJson(report: MonthReport, demo: boolean, batches: Map<string, string>) {
  const ids = new Set(report.rows.flatMap((row) => row.batchIds));
  return {
    ...report,
    demo,
    siteName: sites[report.site],
    batches: [...ids].map((id) => ({ id, name: batches.get(id) })),
  };
}

export function monthSheets(report: MonthReport, demo: boolean, batches: Map<string, string>) {
  const sheets = [{ name: "全場月結", rows: monthCsv(report, demo, batches) }];
  const gaps = report.rows.filter((row) => row.missingFeedDays || row.missingOffers);
  if (gaps.length) {
    sheets.push({
      name: "投料待核",
      rows: [
        [
          "示範資料",
          "場別",
          "月份",
          "池號",
          "開養時間",
          "清池時間",
          "批次",
          "在養作業日",
          "有實投或停餌",
          "缺投料日",
          "未填實投項",
          "投料說明",
          "池期 ID",
        ],
        ...gaps.map((row) => [
          demo,
          sites[report.site],
          report.month,
          row.pond,
          row.cycle.openedAt,
          row.cycle.closedAt,
          names(row, batches),
          row.activeDays,
          row.feedDays,
          row.missingFeedDays,
          row.missingOffers,
          row.feedReason,
          row.cycle.id,
        ]),
      ],
    });
  }
  return sheets;
}
