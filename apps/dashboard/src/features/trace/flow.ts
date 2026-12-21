import type { Event, Leg, Shipment, Stay, Trace } from "@/api/types";
import { fmt, reasons, sites } from "@/lib/farm";

export const movementLabels: Record<string, string> = {
  ...reasons,
  receive: "實收",
  harvest: "收成",
  tag: "上眼標",
  stock: "放養",
  inventory: "盤點開期",
};

export function groupLegs(legs: Leg[]) {
  const groups = new Map<string, Leg[]>();
  for (const leg of legs) {
    const arr = groups.get(leg.eventId) ?? [];
    arr.push(leg);
    groups.set(leg.eventId, arr);
  }
  return Array.from(groups.values());
}

export type FlowNode = {
  id: string;
  kind: "stock" | "pond" | "shipment" | "exit" | "unlinked";
  column: number;
  title: string;
  caption: string;
  value: string;
  issue?: string;
  location?: Pick<Stay, "pond" | "site" | "cycleId">;
  stay?: Stay;
  shipment?: Shipment;
  receipt?: Event;
  entries: Leg[][];
};
export type FlowLink = {
  from: string;
  to: string;
  eventId: string;
  count: number;
  uncertain: boolean;
};
export type Flow = { nodes: FlowNode[]; links: FlowLink[]; focus?: string };

export function signed(n: number) {
  return (n > 0 ? "+" : "") + fmt(n);
}
function countText(n: number) {
  return fmt(n) + " 尾";
}
const siteLabel = { annan: "安南", hualien: "花蓮" };

// A receipt's event ID differs from the dispatch ID. Only the saved shipmentId
// provides the join. Verify its allocations against every signed leg before
// connecting it to specific cycles, including splits by sex in the same pond.
function matchesReceipt(s: Shipment, event: Event, legs: Leg[]) {
  const r = event.data.receive;
  if (
    !r ||
    s.received === undefined ||
    event.batchId !== s.batchId ||
    event.site !== s.target ||
    r.shipmentId !== s.id ||
    r.received !== s.received ||
    (s.receipt && (s.receipt.shipmentId !== s.id || s.receipt.received !== s.received))
  )
    return false;
  const expected = new Map<string, number>();
  let total = 0;
  for (const d of r.destinations ?? []) {
    const key = d.pond + "/" + (d.sex || s.sex || "mixed");
    expected.set(key, (expected.get(key) ?? 0) + d.count);
    total += d.count;
  }
  if (total !== r.received) return false;
  for (const l of legs) {
    if (l.site !== s.target || l.delta <= 0 || l.reason !== "receive") return false;
    const key = l.pond + "/" + (l.sex || "mixed");
    const remaining = expected.get(key);
    if (remaining === undefined) return false;
    expected.set(key, remaining - l.delta);
  }
  return Array.from(expected.values()).every((n) => n === 0);
}

export function shipmentState(s: Shipment) {
  if (s.received === undefined) return "待簽收";
  if (s.received === 0) return "實收 0 尾";
  return s.received === s.sent ? "已簽收" : "差額 " + signed(s.received - s.sent) + " 尾";
}

// One account per pond cycle. Paths describe recorded operations, never the
// presumed identity of animals in a mixed holding or the order of nearby dates.
export function buildFlow(
  batchId: string,
  trace: Trace,
  shipments: Shipment[],
  receipts: Event[],
): Flow {
  const nodes = new Map<string, FlowNode>();
  const links: FlowLink[] = [];
  const stays = new Map(trace.stays.map((s) => [s.cycleId, s]));

  const groups = groupLegs(trace.legs);
  const operations = new Map(groups.map((g) => [g[0].eventId, g]));
  const orders = new Map(shipments.filter((s) => s.batchId === batchId).map((s) => [s.id, s]));
  const byOrder = new Map<string, Event | null>();
  for (const e of receipts) {
    const id = e.data.receive?.shipmentId;
    if (!id || e.kind !== "receive" || e.batchId !== batchId || e.replacedBy) continue;
    byOrder.set(id, byOrder.has(id) ? null : e);
  }
  const confirmed = new Map<string, Event>();
  const orderByReceive = new Map<string, Shipment>();
  for (const s of orders.values()) {
    const e = byOrder.get(s.id);
    if (e && matchesReceipt(s, e, operations.get(e.id) ?? [])) {
      confirmed.set(s.id, e);
      orderByReceive.set(e.id, s);
    }
  }
  function put(node: FlowNode) {
    nodes.set(node.id, node);
    return node;
  }
  function pond(l: Pick<Stay, "site" | "pond" | "cycleId">, column = 0) {
    const key = "cycle/" + l.cycleId;
    const found = nodes.get(key);
    if (found) return found;
    const stay = stays.get(l.cycleId);
    return put({
      id: key,
      kind: "pond",
      column,
      location: l,
      stay,
      title: l.pond,
      caption: siteLabel[l.site] + " · 帳列",
      value: stay ? countText(stay.count) : "存量未核",
      entries: [],
    });
  }
  function link(source: FlowNode, dest: FlowNode, eventId: string, count: number) {
    links.push({
      from: source.id,
      to: dest.id,
      eventId,
      count,
      uncertain: source.kind === "unlinked" || dest.kind === "unlinked",
    });
  }
  function route(source: FlowNode, credits: Leg[]) {
    const totals = new Map<FlowNode, number>();
    for (const l of credits) {
      const dest = pond(l, source.column + 1);
      if (!dest.entries.length && l.reason === "retain")
        dest.caption = siteLabel[l.site] + " · 留種";
      totals.set(dest, (totals.get(dest) ?? 0) + l.delta);
    }
    for (const [dest, count] of totals) link(source, dest, credits[0].eventId, count);
  }
  function shipment(s: Shipment) {
    const id = "shipment/" + s.id;
    const existing = nodes.get(id);
    if (existing) return existing;
    const entry = operations.get(s.id);
    const debit = entry?.[0];
    const valid =
      entry?.length === 1 &&
      debit?.site === s.source &&
      debit.pond === s.pond &&
      debit.reason === "send" &&
      debit.delta === -s.sent;
    const origin = valid ? pond(debit) : undefined;
    const receipt = confirmed.get(s.id);
    const issue = !origin
      ? "移出分錄不完整，來源池期尚待核對。"
      : s.received !== undefined && !receipt
        ? "簽收原單與入帳分錄尚未核對，未連接收方池期。"
        : undefined;
    const node = put({
      id,
      kind: "shipment",
      column: origin ? origin.column + 1 : 0,
      title: siteLabel[s.source] + " → " + siteLabel[s.target],
      caption: "跨場移交",
      value: shipmentState(s),
      shipment: s,
      receipt,
      issue,
      entries: entry ? [entry] : [],
    });
    if (origin) link(origin, node, s.id, s.sent);
    return node;
  }
  for (const group of groups) {
    const first = group[0];
    const { eventId, reason } = first;
    const debits = group.filter((l) => l.delta < 0);
    const credits = group.filter((l) => l.delta > 0);
    const out = debits.reduce((n, l) => n - l.delta, 0);
    const incoming = credits.reduce((n, l) => n + l.delta, 0);
    const dispatch = orders.get(eventId);
    const inbound = orderByReceive.get(eventId);
    const oneReason = group.every((l) => l.reason === reason);
    const local = group.every((l) => l.site === first.site);
    if (
      (reason === "stock" || reason === "inventory") &&
      incoming > 0 &&
      !out &&
      oneReason &&
      local
    ) {
      const start = put({
        id: "start/" + eventId,
        kind: "stock",
        column: 0,
        title: movementLabels[reason],
        caption: sites[first.site],
        value: countText(incoming),
        entries: [group],
      });
      route(start, credits);
    } else if (reason === "send" && dispatch) {
      shipment(dispatch);
    } else if (reason === "receive" && inbound) {
      const order = shipment(inbound);
      order.entries.push(group);
      route(order, credits);
    } else if (
      ["transfer", "separate", "retain"].includes(reason) &&
      oneReason &&
      local &&
      debits.length === 1 &&
      incoming === out
    ) {
      route(pond(debits[0]), credits);
    } else if (
      ["loss", "tag", "harvest"].includes(reason) &&
      oneReason &&
      debits.length === 1 &&
      !incoming
    ) {
      const from = pond(debits[0]);
      const end = put({
        id: "end/" + eventId,
        kind: "exit",
        column: from.column + 1,
        title: movementLabels[reason],
        caption: siteLabel[first.site] + " · " + first.pond,
        value: countText(out),
        entries: [group],
      });
      link(from, end, eventId, out);
    } else {
      const from = debits.length === 1 ? pond(debits[0]) : undefined;
      const unknown = put({
        id: "unlinked/" + eventId,
        kind: "unlinked",
        column: from ? from.column + 1 : 0,
        title: out ? "去向待核" : "來源待核",
        caption: movementLabels[reason] ?? "異動",
        value: countText(incoming || out),
        issue: "無法從原單確認完整來源與去向，僅列已登記的分錄。",
        entries: [group],
      });
      if (from) link(from, unknown, eventId, out);
      if (!out) route(unknown, credits);
    }
    const affected = new Set(group.map((l) => pond(l)));
    for (const p of affected) p.entries.push(group);
  }
  for (const s of orders.values()) shipment(s);
  for (const stay of trace.stays) {
    const node = pond(stay);
    const incoming = node.entries.flat().filter((l) => l.cycleId === stay.cycleId && l.delta > 0);
    const sexes = new Set(incoming.map((l) => l.sex));
    const label =
      sexes.has("female") && sexes.has("male")
        ? "公母"
        : sexes.has("female")
          ? "母"
          : sexes.has("male")
            ? "公"
            : "";
    node.caption = [
      siteLabel[stay.site],
      stay.first.slice(5, 10).replace("-", "/"),
      label || (incoming.some((l) => l.reason === "retain") ? "留種" : ""),
    ]
      .filter(Boolean)
      .join(" · ");
    if (
      !node.entries.some((group) => group.some((l) => l.cycleId === stay.cycleId && l.delta > 0))
    ) {
      node.issue = "此池期沒有可查的移入分錄，來源待核。";
      node.caption = siteLabel[stay.site] + " · 來源待核";
    }
  }
  const all = [...nodes.values()];
  const focus =
    all.find((n) => n.shipment && n.shipment.received === undefined) ??
    all.find((n) => n.shipment && n.shipment.received !== n.shipment.sent) ??
    all.find((n) => n.issue) ??
    all.find((n) => n.shipment) ??
    all.find((n) => n.kind === "pond") ??
    all[0];
  return { nodes: all, links, focus: focus?.id };
}
