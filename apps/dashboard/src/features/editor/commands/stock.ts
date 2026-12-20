import type { Command } from "@/api/commands.generated";
import type { Allocation, Board, Entry } from "@/api/types";
import type { EditRequest } from "@/app/context";
import { acceptsShipment } from "@/features/exchange/shipment";
import type { Draft, Portion } from "../draft";
import { countingBasis, numberValue, pick, required, text } from "./values";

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

// 設定簽收的目的池和池期。實收為零時只有交接單，沒有任何目的池。
export function receiptCommand(
  draft: Draft,
  request: EditRequest,
  board: Board,
  entry: Entry,
): { entry: Entry; command: Command } {
  const { pond } = request;
  const fields = draft.values;
  const shipment = request.shipment;
  if (!shipment || shipment.target !== entry.site || shipment.target !== pond.site)
    throw new Error("請核對交接單與收方場別");
  const received = required(fields.received, "實收尾數");
  if (!Number.isSafeInteger(received) || received > 1e9)
    throw new Error("實收尾數請填不超過十億的非負整數");
  if (received !== shipment.sent && !text(fields, "explanation"))
    throw new Error("請填寫差額說明，不明可填待核");
  const options = board.ponds.filter((p) => acceptsShipment(p, entry.site));
  if (received > 0 && !options.length) throw new Error("收方目前無可分配的池位，請先核對池況");
  const destinations = received === 0 ? [] : allocate(draft.destinations, received);
  if (destinations.some((v) => !options.some((p) => p.code === v.pond)))
    throw new Error("目的池已無法接收，請重新核對");
  const receivedStage = received === 0 ? undefined : text(fields, "receivedStage");
  if (receivedStage && Array.from(receivedStage).length > 24)
    throw new Error("到池階段請填寫 24 字以內");
  const first = destinations[0];
  return {
    entry: {
      ...entry,
      pond: first?.pond ?? "",
      cycleId: options.find((p) => p.code === first?.pond)?.cycleId,
      version: first?.version ?? 0,
    },
    command: {
      kind: "receive",
      data: {
        shipmentId: shipment.id,
        received,
        receivedStage,
        basis: countingBasis(fields),
        destinations,
        explanation: text(fields, "explanation"),
      },
    },
  };
}

export function stockCommand(
  kind: "stock" | "move" | "harvest" | "lifecycle",
  draft: Draft,
): Command {
  const fields = draft.values;
  const numeric = (key: string) => numberValue(fields[key]);
  const stringValue = (key: string) => text(fields, key);
  switch (kind) {
    case "stock":
      return {
        kind,
        data: {
          batch: {
            name: fields.name.trim(),
            family: stringValue("family"),
            genes: stringValue("genes"),
            generation: stringValue("generation"),
            mother: stringValue("mother"),
            father: stringValue("father"),
            spawnDate: stringValue("spawnDate"),
            method: stringValue("method"),
            stage: stringValue("stage"),
            raw: stringValue("raw"),
            n5: numeric("n5"),
            sex: pick(fields.sex, ["male", "female", "mixed", "unknown"] as const),
          },
          count: required(fields.count, "尾數"),
          basis: countingBasis(fields),
        },
      };
    case "move": {
      const count = required(fields.count, "尾數");
      const reason = pick(fields.reason, [
        "transfer",
        "retain",
        "separate",
        "loss",
        "send",
      ] as const);
      return {
        kind,
        data: {
          reason,
          count,
          basis: countingBasis(fields),
          stage: stringValue("stage"),
          bagWeightG: fields.basis === "weighed" ? numeric("bagWeightG") : undefined,
          meanWeightG: fields.basis === "weighed" ? numeric("meanWeightG") : undefined,
          destinations:
            reason === "send" || reason === "loss"
              ? undefined
              : allocate(draft.destinations, count, reason === "separate"),
        },
      };
    }
    case "harvest":
      return {
        kind,
        data: {
          count: required(fields.count, "尾數"),
          meanWeightG: required(fields.meanWeightG, "均重"),
          destination: fields.destination.trim(),
          purpose: pick(fields.purpose, ["food", "breeding", "export", "other"] as const),
          boxes: numeric("boxes"),
          weightKg: numeric("weightKg"),
        },
      };
    case "lifecycle":
      return {
        kind,
        data: {
          action: pick(fields.action, ["hold", "resume", "close", "disable", "enable"] as const),
          reason: stringValue("explain"),
        },
      };
  }
}
