import type { Pond, SourceRecord } from "@/api/types";
import { statusNames } from "@/lib/farm";

// Imported records describe past observations. They cannot establish vacancy.
export function pendingInventory(
  archive: boolean | undefined,
  pond: Pick<Pond, "status" | "cycleId">,
) {
  return !!archive && pond.status === "empty" && !pond.cycleId;
}

export function statusLabel(archive: boolean | undefined, status: Pond["status"]) {
  return archive && status === "empty" ? "盤點待核" : statusNames[status];
}

// The archive endpoint orders rows by day, newest first. Show a mix of
// categories without summing snapshots or converting the original units.
export function recentCategories(rows: SourceRecord[]) {
  const kinds = new Set<string>();
  return rows
    .filter(({ kind }) => {
      if (kinds.has(kind)) return false;
      kinds.add(kind);
      return true;
    })
    .slice(0, 3);
}

export function summaryFields(row: SourceRecord) {
  const entries = Object.entries(row.fields).filter(
    ([key, value]) =>
      !!value.trim() && !/日期|原缸號|工作簿|原批次編號|索引說明|月報原頁文字|家系依據/.test(key),
  );
  function rank(key: string) {
    if (/均重|水溫|溶氧|^pH|日投料量|尾數|取樣數|出苗數量|重量|投餌|階段|原表 ADG/.test(key))
      return 0;
    if (/家系|家族|眼標|月記/.test(key)) return 1;
    return 2;
  }
  return entries.sort(([a], [b]) => rank(a) - rank(b)).slice(0, 3);
}
