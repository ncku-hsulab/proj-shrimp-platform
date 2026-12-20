import type { Board } from "@/api/types";
import type { EditRequest, EditorKind } from "@/app/context";
import { isZeroReceipt } from "@/features/exchange/shipment";
import type { Draft } from "./draft";

export function slotFor(req: EditRequest, kind: EditorKind) {
  return [
    req.pond.site,
    req.shipment ? "" : req.pond.code,
    kind,
    req.send
      ? "send"
      : ["close", "retain", "checklist", "move"].includes(req.assignment ?? "")
        ? req.assignment
        : req.journalKind || "",
    req.event?.id ?? req.shipment?.id ?? req.feedDay ?? req.journalDate ?? "",
  ].join("/");
}

// A newer count can be reviewed. A new cycle may represent a different batch.
export function draftRevision(draft: Draft, kind: EditorKind, board: Board) {
  const findPond = (code: string) =>
    board.ponds.find((pond) => pond.site === draft.entry.site && pond.code === code);
  const current = findPond(draft.entry.pond);
  const periodChanged = kind !== "receive" && (!current || current.cycleId !== draft.entry.cycleId);
  const allocating =
    (kind === "receive" && !isZeroReceipt(draft.values.received)) ||
    (kind === "move" && !["loss", "send"].includes(draft.values.reason));
  const updatedDestinations = allocating
    ? draft.destinations.filter((row) => row.pond && findPond(row.pond)?.version !== row.version)
    : [];
  const outdated =
    periodChanged ||
    (kind !== "receive" && current?.version !== draft.entry.version) ||
    updatedDestinations.length > 0;
  function reviewed(): Draft | undefined {
    if (periodChanged) return;
    return {
      ...draft,
      entry: { ...draft.entry, version: current?.version ?? 0, id: crypto.randomUUID() },
      destinations: !allocating
        ? draft.destinations
        : draft.destinations.map((row) => ({
            ...row,
            version: findPond(row.pond)?.version ?? 0,
          })),
    };
  }
  return { current, periodChanged, updatedDestinations, outdated, reviewed };
}
