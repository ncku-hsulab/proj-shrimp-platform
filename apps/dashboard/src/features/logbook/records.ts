import type { WorkItem, AlgaeOutput, WorkStep, WorkStart, WorkUpdate, Logbook } from "@/api/types";
import type { Cell } from "@/lib/download";
import { sites } from "@/lib/farm";
import { localInput, timestamp, today } from "@/lib/time";

export const categories = {
  handover: "交班",
  incident: "異常",
  maintenance: "維修",
  cleaning: "清潔",
  visit: "參訪",
  algae: "藻房",
  preparation: "備餌",
  other: "其他",
} satisfies Record<WorkStart["kind"], string>;
export const supportsWork = (site: WorkStart["site"], kind: string) =>
  site === "annan" || (kind !== "algae" && kind !== "preparation");
export const states = { open: "待處理", done: "已結案", void: "已作廢" };
export const actions = {
  start: "登記",
  note: "補充進度",
  store: "成品入庫",
  issue: "領用出庫",
  close: "確認結案",
  reopen: "重新開啟",
  void: "作廢保留原單",
} satisfies Record<WorkStep["action"], string>;
export const measurements = {
  tube: "Tube",
  flask: "Flask",
  flab: "Flab",
  cab: "Cab",
  usedL: "取用量 L",
};
export const quantities = Object.keys(measurements) as (keyof typeof measurements)[];
export const units: NonNullable<WorkStart["unit"]>[] = ["份", "g", "顆", "塊", "盒", "包"];
export type View = "all" | "open" | "priority" | "preparation" | "algae";

export function summary(rows: WorkItem[], month: string) {
  const outputs = rows.flatMap(({ start, status }) =>
    start.output && status !== "void" && start.at.startsWith(month) ? [start.output] : [],
  );
  function sum(key: keyof typeof measurements) {
    const values = outputs.flatMap((v) => (v[key] === undefined ? [] : [v[key]]));
    return values.length ? values.reduce((a, b) => a + b, 0) : undefined;
  }
  return {
    days: new Set(
      rows
        .filter(
          (r) => r.status !== "void" && r.start.kind === "algae" && r.start.at.startsWith(month),
        )
        .map((r) => r.start.at.slice(0, 10)),
    ).size,
    tube: sum("tube"),
    flask: sum("flask"),
    flab: sum("flab"),
    cab: sum("cab"),
    usedL: sum("usedL"),
  };
}
export type Sort = "priority" | "latest";

// Attention is a view of the ledger. Never rewrite a task's actual status or due date.
export function priority(item: WorkItem, day: string) {
  if (item.status !== "open") return;
  if (item.start.due && item.start.due < day) return "late";
  if (item.start.due === day) return "today";
  if (item.start.kind === "incident") return "incident";
}

const normalize = (v: string) => v.trim().normalize("NFKC").toLowerCase();
const includes = (q: string, values: (string | undefined)[]) =>
  values.some((v) => v && normalize(v).includes(q));

export function matchingStep(item: WorkItem, text: string) {
  const q = normalize(text);
  if (!q) return;
  return item.steps.findLast((s) => includes(q, [s.actor, s.pond, s.detail, actions[s.action]]));
}

export function matchWork(
  item: WorkItem,
  tab: View,
  text: string,
  category: string,
  day = today(),
) {
  if (tab === "open" && item.status !== "open") return false;
  if (tab === "priority" && !priority(item, day)) return false;
  if (tab === "algae" || tab === "preparation") {
    if (item.start.kind !== tab) return false;
  } else if (category && item.start.kind !== category) return false;
  const q = normalize(text);
  if (!q) return true;
  const w = item.start;
  return (
    includes(q, [
      w.title,
      w.pond,
      w.equipment,
      w.lot,
      w.detail,
      categories[w.kind],
      states[item.status],
    ]) || matchingStep(item, q) !== undefined
  );
}

export function workGroups(rows: WorkItem[], day: string, sort: Sort) {
  // The API returns newest first, including same-day replies on older sheets.
  if (sort === "latest") return [{ key: "latest", name: "最近更新", rows }];
  const groups = {
    priority: [] as WorkItem[],
    open: [] as WorkItem[],
    done: [] as WorkItem[],
    void: [] as WorkItem[],
  };
  for (const item of rows) groups[priority(item, day) ? "priority" : item.status].push(item);
  const byDeadline = (a: WorkItem, b: WorkItem) =>
    (a.start.due ?? "9999-12-31").localeCompare(b.start.due ?? "9999-12-31");
  groups.priority.sort(byDeadline);
  groups.open.sort(byDeadline);
  return [
    { key: "priority", name: "優先追蹤", rows: groups.priority },
    { key: "open", name: "待處理", rows: groups.open },
    { key: "done", name: "已結案", rows: groups.done },
    { key: "void", name: "已作廢", rows: groups.void },
  ].filter((group) => group.rows.length);
}

export function adjacentMonth(month: string, offset: -1 | 1) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export function allowedActions(item: WorkItem): WorkUpdate["action"][] {
  if (item.status === "void") return [];
  const stocked = item.steps.some((s) => s.quantity !== undefined);
  if (item.status === "done") return stocked ? ["reopen"] : ["reopen", "void"];
  const choices: WorkUpdate["action"][] = ["note"];
  if (item.start.kind === "preparation") {
    choices.push("store");
    if (item.stock) choices.push("issue");
  }
  if (!item.stock) choices.push("close");
  if (!stocked) choices.push("void");
  return choices;
}
export type StartDraft = Omit<WorkStart, "at" | "output"> & { when: string; output: AlgaeOutput };
export function startDraft(
  site: WorkStart["site"],
  kind: WorkStart["kind"],
  date?: string,
): StartDraft {
  return {
    id: crypto.randomUUID(),
    when: date ? date + localInput().slice(10) : localInput(),
    site,
    kind,
    detail: "",
    title: "",
    unit: "份",
    output: {},
    done: ["algae", "visit"].includes(kind),
  };
}
export function makeStart(draft: StartDraft): WorkStart {
  const { when, output, unit, lot, ...rest } = draft;
  const text = draft.detail.trim();
  const title = draft.title.trim();
  if (!title || !text) throw new Error("請填寫主旨和工作內容");
  const task: WorkStart = { ...rest, at: timestamp(when), title, detail: text };
  if (draft.kind === "algae") {
    if (!Object.values(output).some((v) => v !== undefined && v !== ""))
      throw new Error("至少登記一項藻房觀測");
    task.output = output;
  }
  if (draft.kind === "preparation") {
    if (!lot?.trim()) throw new Error("請輸入備餌批號");
    task.lot = lot.trim();
    task.unit = unit;
  }
  return task;
}

export function workbook(book: Logbook, demo: boolean) {
  const common = (w: WorkStart) => [demo, sites[w.site], w.id, w.title, categories[w.kind]];
  const columns = ["示範資料", "場別", "工作單ID", "主旨", "類別"];
  const items = book.items;
  const totals = summary(items, book.month);
  const sheets: { name: string; rows: Cell[][] }[] = [
    {
      name: "工作單",
      rows: [
        [
          ...columns,
          "登記時間",
          "關聯池號",
          "池期",
          "目前狀態",
          "交辦期限",
          "器具設備",
          "批號",
          "目前庫存",
          "單位",
          "版本",
        ],
        ...items.map((i) => [
          ...common(i.start),
          i.start.at,
          i.start.pond,
          i.start.cycleId,
          states[i.status],
          i.start.due,
          i.start.equipment,
          i.start.lot,
          i.start.lot ? i.stock : null,
          i.start.unit,
          i.version,
        ]),
      ],
    },
    {
      name: "交班與出入庫歷程",
      rows: [
        [
          ...columns,
          "發生時間",
          "紀錄時間",
          "登記人",
          "作業",
          "內容",
          "批號",
          "數量",
          "單位",
          "領用池",
          "作業ID",
        ],
        ...items.flatMap((i) =>
          i.steps.map((s) => [
            ...common(i.start),
            s.at,
            s.recorded,
            s.actor,
            actions[s.action],
            s.detail,
            i.start.lot,
            s.quantity,
            i.start.unit,
            s.pond,
            s.id,
          ]),
        ),
      ],
    },
    {
      name: "藻房月計",
      rows: [
        ["示範資料", "場別", "月份", "有紀錄天數", ...Object.values(measurements)],
        [demo, sites[book.site], book.month, totals.days, ...quantities.map((k) => totals[k])],
      ],
    },
    {
      name: "藻房原始登記",
      rows: [
        [
          ...columns,
          "發生時間",
          "狀態",
          ...Object.values(measurements),
          "平均密度與單位",
          "飽滿度",
          "備註",
        ],
        ...items
          .filter((i) => i.start.output)
          .map(({ start: w, status }) => [
            ...common(w),
            w.at,
            states[status],
            ...quantities.map((k) => w.output?.[k]),
            w.output?.density,
            w.output?.grade,
            w.detail,
          ]),
      ],
    },
  ];
  return sheets;
}
