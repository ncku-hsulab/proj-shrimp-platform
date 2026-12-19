import type { Api, EventFilter } from "@/api/client";
import { collectEvents } from "@/api/export";
import type {
  Batch,
  Cycle,
  Event,
  Metrics,
  MonthReport,
  Pond,
  Reading,
  Shipment,
} from "@/api/types";
import type { FieldNotes } from "./fieldNotes";
import { localInput } from "@/lib/time";

export type Report = FieldNotes & {
  site: Pond["site"];
  pond: string;
  period: Cycle;
  month: string;
  metrics: Metrics;
  water: Reading[];
  generatedAt: string;
  demo: boolean;
  revision: number;
  sourceTime: string;
  events: Event[];
  batches: Batch[];
  shipments: Shipment[];
  monthClose?: MonthReport;
};

export function eventDay(event: Event): string {
  const shift = event.site === "annan" && event.data.observation?.feed?.day;
  return shift || localInput(new Date(event.at)).slice(0, 10);
}

// The events endpoint filters physical timestamps, not work dates. Annan crews
// may log the last night shift after midnight. Load one extra day and then use
// the explicit work date, excluding events from the adjacent month.
export function eventFilter(pond: Pond, cycle: string, month: string): EventFilter {
  const filter = { site: pond.site, pond: pond.code, cycle };
  if (!month) return filter;
  const [year, index] = month.split("-").map(Number);
  const end = new Date(Date.UTC(year, index, pond.site === "annan" ? 1 : 0));
  return { ...filter, from: month + "-01", to: end.toISOString().slice(0, 10) };
}

function relevantShipments(shipments: Shipment[], events: Event[], month: string) {
  const keys = new Set<string>();
  for (const event of events) {
    if (event.data.move?.reason === "send") keys.add(event.id);
    if (event.data.receive) keys.add(event.data.receive.shipmentId);
  }
  return shipments
    .filter((s) => keys.has(s.id))
    .map((s) => {
      // A shipment received after the selected month was still in transit at close.
      if (!month || !s.arrivedAt || localInput(new Date(s.arrivedAt)).slice(0, 7) <= month)
        return s;
      const copy = { ...s };
      delete copy.received;
      delete copy.receipt;
      delete copy.arrivedAt;
      delete copy.explanation;
      delete copy.receiver;
      return copy;
    });
}

// Re-read the period inside two revision checks. Mixing cached charts with a
// newer event page could otherwise present a plausible but inconsistent ledger.
export async function loadReport(
  api: Api,
  pond: Pond,
  cycle: string,
  month: string,
  demo: boolean,
  cancel?: AbortSignal,
): Promise<Report> {
  if (!cycle) throw new Error("請先選擇養殖期");
  const session = api.signal();
  const signal = cancel ? AbortSignal.any([session, cancel]) : session;
  signal.throwIfAborted();
  const { site, code } = pond;
  const before = month ? await api.month(site, month, signal) : await api.board(signal);
  signal.throwIfAborted();
  const [detail, all] = await Promise.all([
    api.pond(site, code, { cycle, month: month || undefined }, signal),
    collectEvents(api, eventFilter(pond, cycle, month), signal),
  ]);
  signal.throwIfAborted();
  const board = await api.board(signal);
  signal.throwIfAborted();
  if (board.revision !== before.revision || new Set(all.map((e) => e.id)).size !== all.length)
    throw new Error("匯出期間有新作業，已停止下載。請重新核對後再匯出。");
  const period = detail.cycles.find((c) => c.id === cycle);
  if (!period || detail.current !== cycle || detail.metrics.month !== month)
    throw new Error("池期或月份已改變，請重新選擇報表");
  // A transfer/receipt can span several ponds. Membership is checked by the
  // server via event_ponds, never against the first pond in the source event.
  const events = all
    .filter((e) => !e.replacedBy && (!month || eventDay(e).startsWith(month)))
    .reverse();
  const batchIds = new Set(events.map((e) => e.batchId));
  const shipments = relevantShipments(board.shipments, events, month);
  for (const s of shipments) batchIds.add(s.batchId);
  let monthClose: MonthReport | undefined;
  if ("rows" in before) {
    const row = before.rows.find((r) => r.pond === code && r.cycle.id === cycle);
    if (row) {
      for (const id of row.batchIds) batchIds.add(id);
      // The site ledger accounts for tagged animals and contains the closure
      // status as of this month. Export only this cycle, never other ponds.
      monthClose = { ...before, rows: [row] };
    }
  }
  return {
    site,
    pond: code,
    period: monthClose?.rows[0].cycle ?? period,
    month,
    metrics: detail.metrics,
    water: detail.water,
    individualMonths: detail.individualMonths,
    checklists: detail.checklists,
    demo,
    revision: board.revision,
    sourceTime: board.now,
    generatedAt: new Date(board.now).toISOString(),
    events,
    batches: board.batches.filter((b) => b.id && batchIds.has(b.id)),
    shipments,
    monthClose,
  };
}
