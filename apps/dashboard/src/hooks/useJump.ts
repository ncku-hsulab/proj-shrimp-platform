import { useNavigate } from "@tanstack/react-router";
import { defaultSnapshot, localSecond, timestamp } from "@/lib/time";
import { useApp } from "@/app/context";
import { useWorkspaceState, useWorkspaceWriter } from "@/app/state";
import type { Site, EventFilter } from "@/api/client";
import type { Pond } from "@/api/types";

export function useJump() {
  const { area, site: here, select, client, queries } = useApp();
  const write = useWorkspaceWriter();
  const navigate = useNavigate();
  const [, setSnapshot] = useWorkspaceState("snapshotTime", defaultSnapshot);
  const [, setTag] = useWorkspaceState("focusTag", "");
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
      write("traceView/" + here, "flow");
      write("batchSearch/" + here, "");
      write("batchList/" + here, "all");
      write("focusBatch/" + here, id);
      void navigate({ to: "/batches" });
    },
    tag: (tag: string) => {
      if (here !== "annan") select("annan");
      setTag(tag);
      void navigate({ to: area === "browse" ? "/tags" : "/breeding" });
    },
    archive: (pond: Pond) => {
      select(pond.site, pond.code);
      write("sourceHistory", true);
      write("archive/" + pond.site, { pond: pond.code });
      void navigate({ to: area === "browse" ? "/activity" : "/records" });
    },
    records: (filter: EventFilter) => {
      write("sourceHistory", false);
      const scope = filter.site ?? here;
      if (scope !== here) select(scope, filter.pond);
      write("log/" + scope, { ...filter, site: scope });
      void navigate({ to: area === "browse" ? "/activity" : "/records" });
    },
    pond: (site: Site, code: string) => {
      select(site, code);
      setView("map");
      void navigate({ to: "/dashboard" });
    },
    report: (pond: Pond, cycle = "", month = "") => {
      select(pond.site, pond.code);
      write("reportMonth/" + pond.site, month);
      write("reportCycle/" + pond.site, cycle ? pond.code + "/" + cycle : "");
      void navigate({ to: "/reports" });
    },
  };
}
