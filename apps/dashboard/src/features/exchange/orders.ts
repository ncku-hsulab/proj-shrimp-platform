import type { Batch, Shipment, Session } from "@/api/types";
import { bases, sites, writable } from "@/lib/farm";
import { localInput } from "@/lib/time";

export type Stage = "all" | "waiting" | "received" | "difference";
export type Direction = "both" | Shipment["source"];
export type Order = ReturnType<typeof makeOrder>;

export function countBasis(key?: string) {
  return key && Object.hasOwn(bases, key) ? bases[key as keyof typeof bases] : "未記錄";
}

function makeOrder(shipment: Shipment, batch: Batch | undefined) {
  const s = shipment;
  const delta = s.received === undefined ? undefined : s.received - s.sent;
  const receipt =
    s.receipt?.shipmentId === s.id && s.receipt.received === s.received ? s.receipt : undefined;
  const reason = s.explanation || receipt?.explanation;
  const allocations = receipt?.destinations ?? [];
  const destinations =
    s.received && allocations.reduce((n, d) => n + d.count, 0) === s.received ? allocations : [];
  const sentAt = localInput(new Date(s.at)).replace("T", " ");
  const arrivedAt = s.arrivedAt ? localInput(new Date(s.arrivedAt)).replace("T", " ") : undefined;
  const search = [
    s.id,
    s.pond,
    sites[s.source],
    sites[s.target],
    s.sender,
    s.receiver,
    s.note,
    reason,
    sentAt,
    arrivedAt,
    s.sentStage,
    receipt?.receivedStage,
    countBasis(s.basis),
    receipt && countBasis(receipt.basis),
    batch?.name,
    batch?.family,
    batch?.genes,
    batch?.generation,
    batch?.mother,
    batch?.father,
    ...destinations.map((d) => d.pond),
  ]
    .join(" ")
    .normalize("NFKC")
    .toLowerCase();
  return { shipment, batch, delta, receipt, destinations, reason, search, sentAt, arrivedAt };
}

// The board arrives sorted by dispatch time. Keep that order within each
// queue, with actionable arrivals before orders sent to the other station.
export function orderIndex(
  shipments: Shipment[],
  batches: Batch[],
  user: Session,
  site?: Shipment["source"],
) {
  const byId = new Map(batches.map((b) => [b.id, b]));
  const incoming: Order[] = [];
  const outgoing: Order[] = [];
  const signed: Order[] = [];
  for (const s of shipments) {
    const row = makeOrder(s, byId.get(s.batchId));
    if (row.delta !== undefined) signed.push(row);
    else if ((!site || site === s.target) && writable(user, s.target)) incoming.push(row);
    else outgoing.push(row);
  }
  return [...incoming, ...outgoing, ...signed];
}

export function filterOrders(orders: Order[], stage: Stage, direction: Direction, search: string) {
  const terms = search.normalize("NFKC").toLowerCase().trim().split(/\s+/);
  const counts: Record<Stage, number> = { all: 0, waiting: 0, received: 0, difference: 0 };
  const rows: Order[] = [];
  for (const order of orders) {
    if (
      (direction !== "both" && order.shipment.source !== direction) ||
      !terms.every((t) => order.search.includes(t))
    )
      continue;
    counts.all++;
    const state = order.delta === undefined ? "waiting" : "received";
    counts[state]++;
    const difference = order.delta !== undefined && order.delta !== 0;
    if (difference) counts.difference++;
    if (stage === "all" || stage === state || (stage === "difference" && difference))
      rows.push(order);
  }
  return { rows, counts };
}
