import type { Command } from "@/api/commands.generated";
import type { Allocation, Board, Entry, FeedLine, Holding, MaterialRef, Pond } from "@/api/types";
import type { EditRequest, EditorKind } from "@/app/context";
import { localInput, timestamp } from "@/lib/time";
import { holdingKey, makeEntry } from "@/lib/farm";
import { acceptsShipment } from "@/features/exchange/shipment";

export type Fields = Record<string, string>;
export type Portion = { pond: string; count: string; sex: "" | Holding["sex"]; version: number };
export type Draft = {
  entry: Entry;
  when: string;
  values: Fields;
  lines: Fields[];
  stages: Fields[];
  destinations: Portion[];
};
export function blankPortion(): Portion {
  return { pond: "", count: "", sex: "", version: 0 };
}
export const emptyFeed = () => ({
  unit: "g",
  code: "",
  planned: "",
  offered: "",
  residual: "",
  residualSeen: "",
});
function fields(data: object): Fields {
  const ref = (data as { material?: MaterialRef }).material;
  return {
    ...(ref ? { materialId: ref.id, materialVersion: String(ref.version) } : {}),
    ...Object.fromEntries(
      Object.entries(data)
        .filter(([, v]) => typeof v === "number" || typeof v === "string" || typeof v === "boolean")
        .map(([k, v]) => [k, String(v)]),
    ),
  };
}
export function newDraft(req: EditRequest, kind: EditorKind): Draft {
  const { pond: p, event: e } = req;
  const when = e
    ? localInput(new Date(e.at))
    : req.journalDate
      ? req.journalDate + localInput().slice(10)
      : localInput();
  if (kind === "receive" && req.shipment) {
    return {
      entry: {
        id: crypto.randomUUID(),
        site: req.shipment.target,
        pond: "",
        version: 0,
        at: timestamp(when),
      },
      when,
      values: { basis: "estimated", received: "" },
      lines: [],
      stages: [],
      destinations: [blankPortion()],
    };
  }
  const entry = makeEntry(p, timestamp(when));
  const obs = e?.data.observation;
  const item =
    obs?.water ??
    obs?.additive ??
    obs?.sample ??
    obs?.feed ??
    obs?.check ??
    obs?.journal ??
    e?.data.lab;
  const values: Fields = {
    unit: "g",
    kind: kind === "journal" ? (req.journalKind ?? "operation") : "routine",
    mode: p.site === "hualien" ? "daily" : "meal",
    meal: req.feedDay ? "" : String(p.todayFeeds + 1),
    day: req.feedDay ?? "",
    reason: req.send ? "send" : req.assignment === "retain" ? "retain" : "transfer",
    basis: "counted",
    sex: "mixed",
    purpose: "food",
    action:
      req.assignment === "close"
        ? "close"
        : { active: "hold", holding: "resume", disabled: "enable", empty: "disable" }[p.status],
    result: "pending",
    ...fields(item ?? {}),
  };
  if (kind === "journal") {
    Object.assign(values, fields(obs?.journal?.inspection ?? {}));
    values.response = obs?.journal?.action ?? "";
    values.result = obs?.journal?.result ?? "";
  }
  if (p.holdings.length === 1) values.group = holdingKey(p.holdings[0]);
  if (e) {
    entry.supersedes = e.id;
    entry.batchId = e.batchId;
    values.batch = e.batchId ?? "";
  }
  const dest = blankPortion();
  const lines = obs?.feed?.lines?.map(fields);
  return {
    entry,
    when: req.feedDay
      ? req.feedDay +
        (req.assignment === "feed" && req.feedDay === when.slice(0, 10) ? when.slice(10) : "T")
      : when,
    values,
    lines: lines?.length ? lines : [emptyFeed()],
    stages: obs?.check?.stages?.map(fields) ?? [{ stage: "", percent: "" }],
    destinations: [dest],
  };
}
export function numberValue(value?: string): number | undefined {
  if (!value?.trim()) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new Error("請輸入非負的有效數字");
  return n;
}
function required(value: string, key: string) {
  const v = numberValue(value);
  if (v === undefined) throw new Error("請填寫" + key);
  return v;
}
function pick<T extends string>(s: string, options: readonly T[]): T {
  const value = options.find((opt) => opt === s);
  if (!value) throw new Error("欄位選項已改變，請重新選擇");
  return value;
}
const feedUnits = ["g", "kg", "mL", "L", "尾", "隻", "顆", "塊"] as const;
export const units = Object.fromEntries(feedUnits.map((k) => [k, k]));
export const readings = {
  temperature: "水溫 °C",
  ph: "酸鹼值 pH",
  oxygen: "溶氧 mg/L",
  salinity: "鹽度 ppt",
  kh: "總鹼度 mg/L CaCO₃",
  tan: "總氨氮 TAN ppm",
  nitrite: "亞硝酸 NO₂⁻ ppm",
  vibrio: "弧菌數 CFU/mL",
  tbc: "總生菌數 CFU/mL",
  calcium: "鈣離子 mg/L",
  phMin: "pH 下限",
  phMax: "pH 上限",
};
function text(f: Fields, key: string) {
  return f[key]?.trim() || undefined;
}
function reference(row: Fields): MaterialRef | undefined {
  return row.materialId
    ? { id: row.materialId, version: required(row.materialVersion, "品項版本") }
    : undefined;
}
function rowToFeed(row: Fields): FeedLine {
  return {
    code: row.code.trim(),
    material: reference(row),
    unit: pick(row.unit, feedUnits),
    planned: numberValue(row.planned),
    offered: numberValue(row.offered),
    residual: numberValue(row.residual),
    residualSeen: row.residualSeen ? row.residualSeen === "true" : undefined,
  };
}
function allocate(rows: Portion[], count: number, grouping = false): Allocation[] {
  if (rows.some((r) => !r.pond)) throw new Error("請選擇目的池");
  const items = rows.map((r) => ({
    pond: r.pond,
    version: r.version,
    sex: grouping ? r.sex || undefined : undefined,
    count: required(r.count, "分配尾數"),
  }));
  const sum = items.reduce((n, v) => n + v.count, 0);
  if (sum !== count) throw new Error(`已分配 ${sum} 尾，應為 ${count} 尾`);
  return items;
}
function group(p: Pond, key: string) {
  const g = p.holdings.find((x) => holdingKey(x) === key);
  if (!g) throw new Error("請確認來源批次及性別群組");
  return g;
}

export function serialize(
  kind: EditorKind,
  d: Draft,
  req: EditRequest,
  board: Board,
): { entry: Entry; command: Command } {
  const f = d.values;
  const val = (key: string) => numberValue(f[key]);
  const txt = (key: string) => text(f, key);
  const count = () => required(f.count, "尾數");
  const basis = () => pick(f.basis, ["counted", "estimated", "weighed"] as const);
  // A correction to a value must not round away seconds from the original measurement.
  const at =
    req.event && localInput(new Date(req.event.at)) === d.when ? req.event.at : timestamp(d.when);
  const entry: Entry = { ...d.entry, at, note: txt("note") };
  const { pond } = req;
  if (kind === "receive") {
    const shipment = req.shipment;
    if (!shipment || shipment.target !== entry.site || shipment.target !== pond.site)
      throw new Error("請核對交接單與收方場別");
    const received = required(f.received, "實收尾數");
    if (!Number.isSafeInteger(received) || received > 1e9)
      throw new Error("實收尾數請填不超過十億的非負整數");
    if (received !== shipment.sent && !txt("explanation"))
      throw new Error("請填寫差額說明，不明可填待核");
    const options = board.ponds.filter((p) => acceptsShipment(p, entry.site));
    if (received > 0 && !options.length) throw new Error("收方目前無可分配的池位，請先核對池況");
    const destinations = received === 0 ? [] : allocate(d.destinations, received);
    if (destinations.some((v) => !options.some((p) => p.code === v.pond)))
      throw new Error("目的池已無法接收，請重新核對");
    const receivedStage = received === 0 ? undefined : txt("receivedStage");
    if (receivedStage && Array.from(receivedStage).length > 24)
      throw new Error("到池階段請填寫 24 字以內");
    const first = destinations[0];
    entry.pond = first?.pond ?? "";
    entry.cycleId = options.find((p) => p.code === first?.pond)?.cycleId;
    entry.version = first?.version ?? 0;
    return {
      entry,
      command: {
        kind,
        data: {
          shipmentId: shipment.id,
          received,
          receivedStage,
          basis: basis(),
          destinations,
          explanation: txt("explanation"),
        },
      },
    };
  }
  const active = board.ponds.find((p) => p.site === entry.site && p.code === entry.pond);
  if (!active) throw new Error("請重新選擇池位");
  if (kind === "sample" || kind === "check" || kind === "lab") entry.batchId = txt("batch");
  if (kind === "move" || kind === "harvest") {
    const g = group(active, f.group);
    if (count() > g.count) throw new Error(`此群體只有 ${g.count} 尾，請重新核對`);
    entry.batchId = g.batchId;
    entry.sex = g.sex;
  }
  let command: Command;
  switch (kind) {
    case "water": {
      const data = Object.fromEntries(
        Object.keys(readings)
          .filter((k) => txt(k))
          .map((k) => [k, val(k)]),
      );
      if (!Object.keys(data).length && !txt("color"))
        throw new Error("請填寫至少一項水質數據或水色");
      if (txt("ph") && (txt("phMin") || txt("phMax"))) throw new Error("請擇一填寫 pH 單值或範圍");
      command = {
        kind,
        data: {
          ...data,
          kind: pick(f.kind, ["routine", "retest", "monthly"] as const),
          color: txt("color"),
        },
      };
      break;
    }
    case "additive": {
      const material = reference(f);
      if (!material || !f.code) throw new Error("請選擇添加劑");
      const amount = required(f.amount, "添加量");
      if (amount <= 0) throw new Error("添加量須大於零");
      command = {
        kind,
        data: { material, code: f.code, amount, unit: pick(f.unit, feedUnits), lot: txt("lot") },
      };
      break;
    }
    case "feed": {
      const meal = pond.site === "annan";
      if (req.feedDay) {
        const elapsed = Date.parse(d.when.slice(0, 10)) - Date.parse(req.feedDay);
        if (
          !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(d.when) ||
          d.when > localInput() ||
          (elapsed !== 0 && (!meal || elapsed !== 86400000)) ||
          f.day !== req.feedDay
        )
          throw new Error("請核對投餵時間與作業日");
      }
      const stopped = f.stopped === "true";
      command = {
        kind,
        data: {
          day: meal ? txt("day") : undefined,
          mode: meal ? "meal" : "daily",
          meal: meal ? required(f.meal, "餐次") : undefined,
          stopped,
          lines: d.lines
            .filter(
              (row) =>
                !stopped ||
                [row.code, row.planned, row.offered, row.residual, row.residualSeen].some((v) =>
                  v?.trim(),
                ),
            )
            .map(rowToFeed),
        },
      };
      break;
    }
    case "sample":
      command = {
        kind,
        data: {
          sampleCount: val("sampleCount"),
          totalWeightG: val("totalWeightG"),
          estimatedCount: val("estimatedCount"),
          sex: pick(f.sex, ["male", "female", "mixed"] as const),
          feedCode: txt("feedCode"),
          material: reference(f),
        },
      };
      break;
    case "check":
      command = {
        kind,
        data: {
          sampleCount: val("sampleCount"),
          sampleVolumeMl: val("sampleVolumeMl"),
          estimatedCount: val("estimatedCount"),
          dead: val("dead"),
          deformed: val("deformed"),
          activity: txt("activity"),
          feeding: txt("feeding"),
          findings: txt("findings"),
          stages: d.stages
            .filter((x) => x.stage || x.percent)
            .map((x) => ({
              stage: x.stage?.trim().toUpperCase() ?? "",
              percent: numberValue(x.percent),
            })),
        },
      };
      break;
    case "journal": {
      const inspection =
        req.assignment === "checklist" || req.event?.data.observation?.journal?.inspection
          ? {
              count: val("count"),
              maleCount: val("maleCount"),
              femaleCount: val("femaleCount"),
              molts: val("molts"),
              deaths: val("deaths"),
              residualM: f.residualM ? pick(f.residualM, ["yes", "no"] as const) : undefined,
              residualK: f.residualK ? pick(f.residualK, ["yes", "no"] as const) : undefined,
            }
          : undefined;
      if (inspection && Object.values(inspection).every((x) => x === undefined))
        throw new Error("請填寫至少一項巡檢觀察");
      command = {
        kind,
        data: {
          kind: pick(f.kind, ["monthly", "incident", "operation", "handover"] as const),
          inspection,
          text: inspection ? "肥育巡檢" : f.text.trim(),
          cause: txt("cause"),
          action: txt("response"),
          result: txt("result"),
          waterChangePercent: val("waterChangePercent"),
        },
      };
      break;
    }
    case "lab":
      command = {
        kind,
        data: {
          reference: f.reference.trim(),
          item: f.item.trim(),
          result: pick(f.result, [
            "pending",
            "positive",
            "negative",
            "untested",
            "inconclusive",
          ] as const),
          reportDate: txt("reportDate"),
        },
      };
      break;
    case "stock":
      command = {
        kind,
        data: {
          batch: {
            name: f.name.trim(),
            family: txt("family"),
            genes: txt("genes"),
            generation: txt("generation"),
            mother: txt("mother"),
            father: txt("father"),
            spawnDate: txt("spawnDate"),
            method: txt("method"),
            stage: txt("stage"),
            raw: txt("raw"),
            n5: val("n5"),
            sex: pick(f.sex, ["male", "female", "mixed", "unknown"] as const),
          },
          count: count(),
          basis: basis(),
        },
      };
      break;
    case "move": {
      const reason = pick(f.reason, ["transfer", "retain", "separate", "loss", "send"] as const);
      command = {
        kind,
        data: {
          reason,
          count: count(),
          basis: basis(),
          stage: txt("stage"),
          bagWeightG: f.basis === "weighed" ? val("bagWeightG") : undefined,
          meanWeightG: f.basis === "weighed" ? val("meanWeightG") : undefined,
          destinations:
            reason === "send" || reason === "loss"
              ? undefined
              : allocate(d.destinations, count(), reason === "separate"),
        },
      };
      break;
    }
    case "harvest":
      command = {
        kind,
        data: {
          count: count(),
          meanWeightG: required(f.meanWeightG, "均重"),
          destination: f.destination.trim(),
          purpose: pick(f.purpose, ["food", "breeding", "export", "other"] as const),
          boxes: val("boxes"),
          weightKg: val("weightKg"),
        },
      };
      break;
    case "lifecycle":
      command = {
        kind,
        data: {
          action: pick(f.action, ["hold", "resume", "close", "disable", "enable"] as const),
          reason: txt("explain"),
        },
      };
      break;
  }
  return { entry, command };
}
