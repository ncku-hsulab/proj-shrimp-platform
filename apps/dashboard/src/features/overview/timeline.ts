import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/app/context";
import type { TimelineDay } from "@/api/types";

export const dayMs = 86400000;
export const earliest = Date.parse("1900-01-01T00:00:00+08:00");
export function useTimeline() {
  const { api, site, board } = useApp();
  return useQuery({
    queryKey: ["timeline", site, board.revision],
    queryFn: ({ signal }) => api.timeline(site, signal),
    staleTime: 60000,
    gcTime: 120000,
    select: indexDays,
  });
}
function indexDays(data: { days: TimelineDay[] }) {
  return new Map(data.days.map((row) => [row.day, row]));
}
export function dayStart(day: string) {
  return Date.parse(day + "T00:00:00+08:00");
}
export function windowEnd(end: number, delta: number, span: number, now: number) {
  return Math.min(now, Math.max(earliest + span, Math.round(end + delta)));
}
