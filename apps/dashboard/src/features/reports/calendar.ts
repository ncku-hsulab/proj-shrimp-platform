import type { FeedDay } from "@/api/types";
import { fmt } from "@/lib/farm";

export function calendarDates(month: string) {
  const [year, index] = month.split("-").map(Number);
  const size = new Date(Date.UTC(year, index, 0)).getUTCDate();
  const offset = new Date(Date.UTC(year, index - 1, 1)).getUTCDay();
  const dates = Array.from(
    { length: size },
    (_, i) => month + "-" + String(i + 1).padStart(2, "0"),
  );
  return { dates, offset };
}

export function dayMark(item: FeedDay | undefined, active: boolean) {
  if (!item)
    return active
      ? { label: "待記", description: "在養日尚無投料紀錄", state: "missing" }
      : { label: "—", description: "無作業需求", state: "outside" };
  if (item.stopped) return { label: "停餌", description: "已確認停餌", state: "stopped" };
  const extra = [
    item.missingOffers ? item.missingOffers + " 項未填實投" : "",
    item.otherUnits ? "非重量單位另計" : "",
  ].filter(Boolean);
  if (item.offeredG === undefined) {
    return {
      label: item.missingOffers ? "未填" : "另計",
      description: extra.join("，") || "未登記重量",
      state: item.missingOffers ? "missing" : "other",
    };
  }
  return {
    label: fmt(item.offeredG, 2) + (extra.length ? "*" : ""),
    description: ["實投 " + fmt(item.offeredG, 4) + " g", ...extra].join("，"),
    state: item.missingOffers ? "partial" : "complete",
  };
}
