import type { Site } from "@/api/client";
import type { Pond } from "@/api/types";
import { pondStage, type Scope } from "@/lib/workflow";

// Suggestions only. The ledger decides which movements and receipts are valid.
type TransferPolicy = {
  retain?: Scope;
  stageShortcuts: readonly string[];
  preferred: Partial<Record<Scope, Scope>>;
};

export const transferPolicy: Record<Site, TransferPolicy> = {
  annan: {
    retain: "grow",
    stageShortcuts: ["N5", "Z1", "PL12", "PL13"],
    preferred: { nursery: "nursery", grow: "grow", finish: "finish" },
  },
  hualien: { stageShortcuts: ["PL12", "PL13", "PL14"], preferred: { grow: "grow" } },
};

export function preferredStage(pond: Pond, retain: boolean) {
  const rule = transferPolicy[pond.site];
  return retain ? rule.retain : rule.preferred[pondStage(pond)];
}

export function splitEvenly(total: number, length: number) {
  if (!Number.isSafeInteger(total) || total < length || length < 1) return [];
  return Array.from(
    { length },
    (_, i) => Math.floor(total / length) + (i < total % length ? 1 : 0),
  );
}
