import { Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/app/context";
import { writable } from "@/lib/farm";
import { Loading, Problem } from "@/components/States";
import { BroodPanel } from "./BroodPanel";
import { useWorkspaceState } from "@/app/state";

import { tagSources } from "./draft";
import { BroodStart } from "./BroodStart";
export function BroodPage({
  embedded = false,
  spawning = false,
}: {
  embedded?: boolean;
  spawning?: boolean;
}) {
  const { queries, board, user, save, site, area } = useApp();
  const data = useQuery({ ...queries.brood(), enabled: site === "annan" });
  const [tag] = useWorkspaceState("focusTag", "");
  if (site !== "annan") return <Navigate to={area === "work" ? "/work" : "/dashboard"} replace />;
  if (!data.data)
    return data.error ? (
      <Problem error={data.error} retry={() => void data.refetch()} />
    ) : (
      <Loading />
    );
  const canWrite = area === "work" && writable(user, "annan");
  if (
    canWrite &&
    !data.data.animals.length &&
    !data.data.retired.length &&
    !tagSources(board).length &&
    board.ponds.some((p) => p.site === site && p.pendingInventory)
  )
    return <BroodStart embedded={embedded} />;
  return (
    <BroodPanel
      embedded={embedded}
      spawning={spawning}
      board={board}
      brood={data.data}
      canWrite={canWrite}
      initialTag={tag}
      save={(entry, data) => save(entry, { kind: "brood", data })}
    />
  );
}
