import type { Entry, Holding, MaterialRef } from "@/api/types";
import type { EditRequest, EditorKind } from "@/app/context";
import { localInput, timestamp } from "@/lib/time";
import { holdingKey, makeEntry } from "@/lib/farm";

export type Fields = Record<string, string>;
export type Portion = { pond: string; count: string; sex: "" | Holding["sex"]; version: number };
export type Draft = {
  report?: File;
  entry: Entry;
  when: string;
  values: Fields;
  lines: Fields[];
  stages: Fields[];
  destinations: Portion[];
};

export type DraftProps = {
  draft: Draft;
  request: EditRequest;
  change: <K extends keyof Omit<Draft, "entry">>(key: K, value: Draft[K]) => void;
};

export function draftInputs({ draft, change }: DraftProps) {
  const fields = draft.values;
  return {
    fields,
    set: (key: string, value: string) => change("values", { ...fields, [key]: value }),
  };
}

export function isInspection({ assignment, event }: EditRequest) {
  return assignment === "checklist" || !!event?.data.observation?.journal?.inspection;
}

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
  const lines = obs?.feed?.lines?.map((line, i) => ({
    ...fields(line),
    localKey: "original-" + i,
  }));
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

export const feedUnits = ["g", "kg", "mL", "L", "尾", "隻", "顆", "塊"] as const;
export const units = Object.fromEntries(feedUnits.map((k) => [k, k]));
