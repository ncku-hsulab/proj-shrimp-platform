import type { Command } from "@/api/commands.generated";
import type { Allocation, Board, Entry, FeedLine, Holding, Pond } from "@/api/types";
import type { EditRequest, EditorKind } from "@/app/context";
import { localInput, timestamp } from "@/lib/time";
import { holdingKey, makeEntry } from "@/lib/farm";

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
  return Object.fromEntries(
    Object.entries(data)
      .filter(([, v]) => typeof v === "number" || typeof v === "string" || typeof v === "boolean")
      .map(([k, v]) => [k, String(v)]),
  );
}
export function newDraft(req: EditRequest, kind: EditorKind): Draft {
  const { pond: p, event: e } = req;
  const when = e ? localInput(new Date(e.at)) : localInput();
  const entry = makeEntry(p, timestamp(when));
  const obs = e?.data.observation;
  const item = obs?.water ?? obs?.sample ?? obs?.feed ?? obs?.check ?? obs?.journal ?? e?.data.lab;
  const values: Fields = {
    kind: kind === "journal" ? "operation" : "routine",
    mode: p.site === "hualien" ? "daily" : "meal",
    meal: String(p.todayFeeds + 1),
    reason: req.send ? "send" : "transfer",
    basis: "counted",
    sex: "mixed",
    purpose: "food",
    action: { active: "hold", holding: "resume", disabled: "enable", empty: "disable" }[p.status],
    result: "pending",
    ...fields(item ?? {}),
  };
  if (kind === "journal") {
    values.response = obs?.journal?.action ?? "";
    values.result = obs?.journal?.result ?? "";
  }
  if (p.holdings.length === 1) values.group = holdingKey(p.holdings[0]);
  if (e) {
    entry.supersedes = e.id;
    entry.batchId = e.batchId;
    values.batch = e.batchId ?? "";
  }
  if (kind === "receive") {
    values.basis = "estimated";
    values.received = "";
  }
  const dest = blankPortion();
  const lines = obs?.feed?.lines?.map(fields);
  return {
    entry,
    when,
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
function rowToFeed(row: Fields): FeedLine {
  return {
    code: row.code.trim(),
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
    case "feed": {
      const meal = pond.site === "annan";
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
    case "journal":
      command = {
        kind,
        data: {
          kind: pick(f.kind, ["monthly", "incident", "operation", "handover"] as const),
          text: f.text.trim(),
          cause: txt("cause"),
          action: txt("response"),
          result: txt("result"),
          waterChangePercent: val("waterChangePercent"),
        },
      };
      break;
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
    case "receive": {
      const received = required(f.received, "實收尾數");
      if (!req.shipment) throw new Error("找不到交接單");
      const destinations = received === 0 ? [] : allocate(d.destinations, received);
      entry.pond = destinations[0]?.pond ?? "";
      entry.cycleId = board.ponds.find(
        (p) => p.site === entry.site && p.code === entry.pond,
      )?.cycleId;
      entry.version = destinations[0]?.version ?? 0;
      command = {
        kind,
        data: {
          shipmentId: req.shipment.id,
          received,
          basis: basis(),
          destinations,
          explanation: txt("explanation"),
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
