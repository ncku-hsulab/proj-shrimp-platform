import type { Event } from "@/api/types";
import type { Cell } from "@/lib/download";
import { journals, kinds, labNames, sites } from "@/lib/farm";
import { details } from "@/features/ledger/details";
import { eventDay, type Report } from "./snapshot";

export function feedRows(events: Event[]): Cell[][] {
  const rows: Cell[][] = [
    [
      "作業日",
      "發生時間",
      "作業編號",
      "填報方式",
      "餐次",
      "停餌",
      "料號",
      "原始單位",
      "原訂",
      "實投",
      "殘餌",
      "看見殘餌",
      "備註",
    ],
  ];
  for (const e of events) {
    const f = e.data.observation?.feed;
    if (!f) continue;
    for (const line of f.lines?.length ? f.lines : [undefined]) {
      rows.push([
        eventDay(e),
        e.at,
        e.id,
        f.mode === "daily" ? "每日總量" : "分餐",
        f.meal,
        !!f.stopped,
        line?.code,
        line?.unit,
        line?.planned,
        line?.offered,
        line?.residual,
        line?.residualSeen,
        e.note,
      ]);
    }
  }
  return rows;
}

export function journalRows(events: Event[]): Cell[][] {
  const rows: Cell[][] = [
    ["發生時間", "作業編號", "類別", "記事", "原因", "處置", "結果", "換水比例 %", "備註"],
  ];
  for (const e of events) {
    const j = e.data.observation?.journal;
    if (j)
      rows.push([
        e.at,
        e.id,
        journals[j.kind],
        j.text,
        j.cause,
        j.action,
        j.result,
        j.waterChangePercent,
        e.note,
      ]);
  }
  return rows;
}

export function labRows(events: Event[]): Cell[][] {
  const rows: Cell[][] = [
    ["發生時間", "作業編號", "批次編號", "送檢編號", "項目", "結果", "報告日期", "備註"],
  ];
  for (const e of events) {
    const lab = e.data.lab;
    if (lab)
      rows.push([
        e.at,
        e.id,
        e.batchId,
        lab.reference,
        lab.item,
        labNames[lab.result],
        lab.reportDate,
        e.note,
      ]);
  }
  return rows;
}

export function checkRows(events: Event[]): Cell[][] {
  const rows: Cell[][] = [
    [
      "發生時間",
      "作業編號",
      "批次編號",
      "發育階段",
      "取樣水量 mL",
      "抽樣尾數",
      "推估尾數",
      "畸形",
      "死亡",
      "活力",
      "攝食情形",
      "所見",
      "備註",
    ],
  ];
  for (const e of events) {
    const c = e.data.observation?.check;
    if (!c) continue;
    const stages = c.stages
      ?.map((s) => s.stage + (s.percent == null ? "" : " " + s.percent + "%"))
      .join("、");
    rows.push([
      e.at,
      e.id,
      e.batchId,
      stages,
      c.sampleVolumeMl,
      c.sampleCount,
      c.estimatedCount,
      c.deformed,
      c.dead,
      c.activity,
      c.feeding,
      c.findings,
      e.note,
    ]);
  }
  return rows;
}

export function eventRows(report: Report, batches: Map<string, string>): Cell[][] {
  return [
    [
      "作業日",
      "發生時間",
      "作業編號",
      "作業",
      "報表場別",
      "報表池號",
      "報表池期",
      "原單場別",
      "原單池號",
      "原單池期",
      "批次編號",
      "批次",
      "摘要",
      "內容",
      "備註",
      "登記時間",
      "登記人",
      "來源",
      "取代作業編號",
      "個體眼標",
      "個體移往池號",
    ],
    ...report.events.map((e) => [
      eventDay(e),
      e.at,
      e.id,
      e.data.move && e.pond !== report.pond ? "移入" : kinds[e.kind],
      sites[report.site],
      report.pond,
      report.period.id,
      sites[e.site],
      e.pond,
      e.cycleId,
      e.batchId,
      e.batchId ? batches.get(e.batchId) : undefined,
      e.summary,
      details(e)
        .filter(([key]) => key !== "備註")
        .map(([k, v]) => k + " " + v)
        .join("、"),
      e.note,
      e.recorded,
      e.actor,
      e.source,
      e.supersedes,
      e.data.brood?.tag,
      e.data.brood?.to,
    ]),
  ];
}
