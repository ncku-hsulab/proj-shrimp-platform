import { Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/app/context";
import { writable } from "@/lib/farm";
import { Loading, Problem } from "@/components/States";
import { BroodPanel } from "./BroodPanel";
import { useWorkspaceState } from "@/app/state";

export function BroodPage() {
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
  return (
    <>
      <div className="page-head">
        <div>
          <h1>種蝦與繁殖</h1>
          <p>安南試驗場 · 眼標、配對與子代紀錄</p>
        </div>
      </div>
      <BroodPanel
        board={board}
        brood={data.data}
        canWrite={area === "work" && writable(user, "annan")}
        initialTag={tag}
        save={(entry, data) => save(entry, { kind: "brood", data })}
      />
    </>
  );
}
