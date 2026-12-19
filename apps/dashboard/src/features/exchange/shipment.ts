import type { Batch, Pond, Shipment } from "@/api/types";

// A zero receipt confirms a shipment but has no receiving pond or observed stage.
// Empty number inputs are still unanswered. Browser strings "00" and "0.0" are zero.
export function isZeroReceipt(value?: string) {
  return Boolean(value?.trim()) && Number(value) === 0;
}

export function acceptsShipment(pond: Pond, site: Shipment["target"]) {
  return pond.site === site && (pond.status === "active" || pond.status === "empty");
}

export function shipmentFacts(batch: Batch | undefined, shipment: Shipment) {
  return [
    "家系 " + (batch?.family || "—"),
    "代數 " + (batch?.generation || "—"),
    "母蝦眼標 " + (batch?.mother || "—"),
    "移出階段 " + (shipment.sentStage || "—"),
  ].join(" · ");
}
