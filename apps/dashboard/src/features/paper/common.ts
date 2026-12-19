import type { PaperForm } from "@/api/types";
import { sites } from "@/lib/farm";
import { localInput } from "@/lib/time";
import type { Kind } from "./schema";

export const titles: Record<Kind, string> = {
  water: "水質巡測",
  feed: "投餵紀錄",
  weigh: "個體秤重",
  checklist: "肥育巡檢",
};
export const pageSize = 16;
export const serial = (id: string) => id.slice(0, 8).toUpperCase();
export function contextLine(form: PaperForm) {
  return [
    sites[form.site],
    form.date,
    form.feedCode,
    form.kind === "feed" ? (form.meal ? "第 " + form.meal + " 餐" : "每日總量") : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
}
export const completed = (form: PaperForm) => form.rows.filter((row) => row.entryId).length;
export const isIdentifier = (value: string) =>
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value.trim());
export const shortTime = (value: string) => localInput(new Date(value)).slice(11);
export function describe(problem: unknown) {
  return problem instanceof Error ? problem.message : "無法完成作業，請重新檢查。";
}
