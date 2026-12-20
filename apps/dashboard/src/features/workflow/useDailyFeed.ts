import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { siteVersions } from "@/features/rounds/references";
import { feedDayKey } from "@/lib/workflow";
import { fmt } from "@/lib/farm";
import type { Event, Pond } from "@/api/types";

export function labelOfFeed(e?: Event) {
  const f = e?.data.observation?.feed;
  if (!f) return "未登記";
  if (f.stopped) return "停餌";
  if (
    !f.lines?.length ||
    f.lines.some((l) => l.offered === undefined || !(l.unit === "g" || l.unit === "kg"))
  )
    return "查看原單";
  return (
    fmt(f.lines.reduce((sum, l) => sum + (l.offered ?? 0) * (l.unit === "kg" ? 1000 : 1), 0)) + " g"
  );
}

export function useDailyFeed(enabled: boolean) {
  const { site, board, queries } = useApp();
  const today = board.now.slice(0, 10);
  const [day, setDay] = useWorkspaceState(feedDayKey(site, today), today);
  const valid = day.length === 10 && day <= today && day >= "1900-01-01";
  const query = useQuery({
    ...queries.roundReferences(site, day, enabled ? siteVersions(board, site) : ""),
    enabled: enabled && valid,
  });
  const refs = new Map(query.data?.rows.map((r) => [r.pond, r]));
  function existing(p: Pond) {
    const row = refs.get(p.code);
    return row?.cycleId === p.cycleId && row?.version === p.version
      ? row?.entries.find((e) => e.kind === "feed")
      : undefined;
  }
  function ready(p: Pond) {
    const row = refs.get(p.code);
    return (
      !!row &&
      row.cycleId === p.cycleId &&
      row.version === p.version &&
      !!p.openedAt &&
      p.openedAt.slice(0, 10) <= day
    );
  }
  return { query, day, setDay, today, valid, existing, ready };
}
