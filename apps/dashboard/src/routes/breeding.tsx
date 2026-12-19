import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/app/context";
import { writable } from "@/lib/farm";
import { Loading, Problem } from "@/components/States";
import { BroodPanel } from "@/features/brood/BroodPanel";
import { useWorkspaceState } from "@/app/state";

export const Route = createFileRoute("/breeding")({ component: Breeding });
function Breeding() {
  const { queries, board, user, save } = useApp();
  const data = useQuery(queries.brood());
  const [tag] = useWorkspaceState("focusTag", "");
  if (!data.data)
    return data.error ? (
      <Problem error={data.error} retry={() => void data.refetch()} />
    ) : (
      <Loading />
    );
  return (
    <>
      <div className="page-head">
        <div>
          <h1>種蝦與繁殖</h1>
          <p>安南試驗場 · 從個體眼標回查催熟、待產與子代分缸</p>
        </div>
      </div>
      <BroodPanel
        board={board}
        brood={data.data}
        canWrite={writable(user, "annan")}
        initialTag={tag}
        save={(entry, data) => save(entry, { kind: "brood", data })}
      />
    </>
  );
}
