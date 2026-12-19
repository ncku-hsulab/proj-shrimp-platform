import { useNavigate } from "@tanstack/react-router";
import { defaultSnapshot, localSecond, timestamp } from "@/lib/time";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import type { Site, EventFilter } from "@/api/client";
import type { Pond } from "@/api/types";

export function useJump() {
  const { select, client, queries } = useApp();
  const navigate = useNavigate();
  const [, setSnapshot] = useWorkspaceState("snapshotTime", defaultSnapshot);
  const [, setBatch] = useWorkspaceState("focusBatch", "");
  const [, setSearch] = useWorkspaceState("batchSearch", "");
  const [, setStage] = useWorkspaceState<"all" | "cross">("batchList", "all");
  const [, setOffset] = useWorkspaceState("logScroll", 0);
  const [, setMonth] = useWorkspaceState("reportMonth", "");
  const [, setTag] = useWorkspaceState("focusTag", "");
  const [, setFilter] = useWorkspaceState<EventFilter>("log", {});
  const [, setCycle] = useWorkspaceState("reportCycle", "");
  const [, setView] = useWorkspaceState<"list" | "map">("overviewView", "map");
  return {
    snapshot: (pond: Pond, at: string) => {
      select(pond.site, pond.code);
      const local = localSecond(new Date(at));
      setSnapshot(local);
      // Start the selected snapshot in parallel with route loading. TanStack
      // Query shares this request with History. Never fetch while scrubbing.
      void client.prefetchQuery(queries.history(pond.site, timestamp(local)));
      void navigate({ to: "/history" });
    },
    batch: (id: string) => {
      setSearch("");
      setStage("all");
      setBatch(id);
      void navigate({ to: "/batches" });
    },
    tag: (tag: string) => {
      setTag(tag);
      void navigate({ to: "/breeding" });
    },
    records: (filter: EventFilter) => {
      setOffset(0);
      setFilter(filter);
      void navigate({ to: "/records" });
    },
    pond: (site: Site, code: string) => {
      select(site, code);
      setView("map");
      void navigate({ to: "/" });
    },
    report: (pond: Pond, cycle = "", month = "") => {
      select(pond.site, pond.code);
      setMonth(month);
      setCycle(cycle ? pond.code + "/" + cycle : "");
      void navigate({ to: "/reports" });
    },
  };
}
