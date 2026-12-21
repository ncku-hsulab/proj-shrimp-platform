import type { Event } from "@/api/types";
import {
  bases,
  fmt,
  journals,
  labNames,
  reasons,
  sexNames,
  statusAction,
  waterKinds,
} from "@/lib/farm";
import { readings } from "@/features/editor/waterReadings";

export function details(event: Event) {
  const { observation: o, stock, lab, harvest, move, receive, lifecycle, brood } = event.data;
  const list: [string, string][] = [];
  function append(name: string, value?: number | string | boolean, unit = "") {
    if (value === "" || value == null) return;
    list.push([name, (typeof value === "boolean" ? (value ? "是" : "否") : String(value)) + unit]);
  }
  if (o?.water) {
    const water = o.water;
    append("類別", waterKinds[water.kind]);
    append("水色", water.color);
    for (const key of Object.keys(readings) as Array<keyof typeof readings>)
      append(readings[key], water[key]);
  }
  if (o?.additive) {
    const x = o.additive;
    append("品號", x.code);
    append("添加量", x.amount, " " + x.unit);
    append("產品批號", x.lot);
  }
  if (o?.feed) {
    const feed = o.feed;
    append("作業日", feed.day ?? event.at.slice(0, 10));
    append("頻率", feed.mode === "daily" ? "每日總量" : "第 " + feed.meal + " 餐");
    append("停餌", !!feed.stopped);
    for (const [i, l] of (feed.lines ?? []).entries()) {
      append("料號 " + (i + 1), l.code);
      append("原訂", l.planned, " " + l.unit);
      append("實投", l.offered, " " + l.unit);
      append("殘餌", l.residual, " " + l.unit);
      append("看見殘餌", l.residualSeen);
    }
  }
  if (o?.sample) {
    const x = o.sample;
    append("性別群組", sexNames[x.sex ?? "mixed"]);
    append("樣本數", x.sampleCount, " 尾");
    append("樣本總重", x.totalWeightG, " g");
    if (x.totalWeightG !== undefined && x.sampleCount)
      append("均重", fmt(x.totalWeightG / x.sampleCount, 3), " g／尾");
    append("推估存量", x.estimatedCount, " 尾");
    append("料號", x.feedCode);
  }
  if (o?.check) {
    const x = o.check;
    append(
      "發育階段",
      x.stages
        ?.map((v) => v.stage + (v.percent !== undefined ? " " + v.percent + "%" : ""))
        .join("、"),
    );
    append("取樣水量", x.sampleVolumeMl, " mL");
    append("抽樣尾數", x.sampleCount);
    append("估計尾數", x.estimatedCount);
    append("畸形", x.deformed);
    append("死亡", x.dead);
    append("活力", x.activity);
    append("攝食情形", x.feeding);
    append("所見", x.findings);
  }
  if (o?.journal) {
    const j = o.journal;
    append("類別", journals[j.kind]);
    append("記事", j.text);
    if (j.inspection) {
      const r = j.inspection;
      append("在池隻數", r.count);
      append("母蝦隻數", r.femaleCount);
      append("公蝦隻數", r.maleCount);
      append("脫殼數", r.molts);
      append("死亡觀察數", r.deaths);
      append("殘餌 M", r.residualM ? (r.residualM === "yes" ? "有" : "無") : undefined);
      append("殘餌 K", r.residualK ? (r.residualK === "yes" ? "有" : "無") : undefined);
    }
    append("原因", j.cause);
    append("處置", j.action);
    append("結果", j.result);
    append("換水比例", j.waterChangePercent, "%");
  }
  if (stock) {
    append("放養尾數", stock.count);
    append("依據", bases[stock.basis]);
    append("批次名稱", stock.batch.name);
    append("家系", stock.batch.family);
    append("基因", stock.batch.genes);
    append("代數", stock.batch.generation);
    append("母蝦眼標", stock.batch.mother);
    append("父系或公蝦眼標", stock.batch.father);
    append("產卵日", stock.batch.spawnDate);
    append("交配方式", stock.batch.method);
    if (stock.batch.sex) append("性別群組", sexNames[stock.batch.sex]);
    append("N5", stock.batch.n5, " 尾");
    append("階段", stock.batch.stage);
    append("原始識別", stock.batch.raw);
  }
  if (lab) {
    append("送檢編號", lab.reference);
    append("項目", lab.item);
    append("結果", labNames[lab.result]);
    append("報告日期", lab.reportDate);
  }
  if (harvest) {
    append("收成尾數", harvest.count);
    append("平均重量", harvest.meanWeightG, " g／尾");
    append("實秤總重", harvest.weightKg, " kg");
    append(
      "用途",
      { food: "食用", breeding: "種蝦", export: "出口", other: "其他" }[harvest.purpose],
    );
    append("去向", harvest.destination);
    append("盒數", harvest.boxes);
  }
  if (move) {
    append("作業", reasons[move.reason]);
    append("移出尾數", move.count);
    append("階段", move.stage);
    append("依據", bases[move.basis]);
    append("蝦袋淨重", move.bagWeightG, " g");
    append("均重", move.meanWeightG, " g／尾");
  }
  if (receive) {
    append("實收", receive.received, " 尾");
    append("到池階段", receive.receivedStage);
    append("依據", bases[receive.basis]);
    append("差額說明", receive.explanation);
  }
  for (const v of receive?.destinations ?? move?.destinations ?? [])
    append("移入 " + v.pond, fmt(v.count) + " 尾" + (v.sex ? " · " + sexNames[v.sex] : ""));
  if (lifecycle) {
    append("操作", statusAction[lifecycle.action]);
    for (const g of lifecycle.groups ?? [])
      append(
        g.batch.name + " · " + sexNames[g.batch.sex ?? "mixed"],
        fmt(g.count) + " 尾 · " + bases[g.basis],
      );
    append("原因", lifecycle.reason);
  }
  if (brood) {
    append("說明", event.summary);
    append("眼標", brood.tag);
    append("個體體重", brood.weightG, " g");
    append("卵巢階段", brood.ovaryStage);
    append("卵數", brood.eggs);
    append("受精率", brood.fertilityPct, "%");
    append("N2", brood.n2);
    append("N5", brood.n5);
    append("原因", brood.reason);
    append("觀察", brood.note);
    append("未測原因", brood.stageNotMeasured);
    if (brood.shellStatus)
      append(
        "殼標狀態",
        { changed: "已更換", pending: "待核對", unmarked: "未配標" }[brood.shellStatus],
      );
    append("原殼標", brood.shellPrevious);
    append("新殼標", brood.shellCurrent);
    append("辨識備註", brood.shellNote);
    append("暫置位置", brood.temporaryLocation);
    append("備缸", brood.nurseryPrep);
    append("交班", brood.handover);
    for (const a of brood.allocations ?? []) append(a.pond, a.count, " 尾");
  }
  append("備註", event.note);
  return list;
}
