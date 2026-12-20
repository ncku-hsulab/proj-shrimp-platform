import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { Loading } from "@/components/States";
import { norm } from "@/lib/farm";

// Printed labels identify a physical pond. Resolve the current cycle only after sign-in.
export const Route = createFileRoute("/p/$site/$pond")({ component: FromLabel });
function FromLabel() {
  const { site, pond } = Route.useParams();
  const { board, select } = useApp();
  const target = board.ponds.find((p) => p.site === site && p.code === norm(pond, p.site));
  const [, setMode] = useWorkspaceState<"map" | "list">("overviewView", "map");
  const [, show] = useWorkspaceState("phoneDetail", false);
  const navigate = useNavigate();
  useEffect(() => {
    if (!target) return;
    select(target.site, target.code);
    setMode("map");
    show(matchMedia("(max-width:960px)").matches);
    void navigate({ to: "/dashboard", replace: true });
  }, [target, setMode, select, show, navigate]);
  return target ? (
    <Loading label="找到池位" />
  ) : (
    <div className="center-state">
      <h1>無法識別池位</h1>
      <p>請核對標籤的場別與池號。</p>
      <Link to="/dashboard">回到場域總覽</Link>
    </div>
  );
}
