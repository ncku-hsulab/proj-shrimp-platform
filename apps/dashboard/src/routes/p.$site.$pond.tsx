import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useApp } from "@/app/context";
import { useWorkspaceWriter } from "@/app/state";
import { Loading } from "@/components/States";
import { norm } from "@/lib/farm";

// Printed labels identify a physical pond. Resolve the current cycle only after sign-in.
export const Route = createFileRoute("/p/$site/$pond")({ component: FromLabel });
function FromLabel() {
  const { site, pond } = Route.useParams();
  const { board, select } = useApp();
  const target = board.ponds.find((p) => p.site === site && p.code === norm(pond, p.site));
  const write = useWorkspaceWriter();
  const navigate = useNavigate();
  useEffect(() => {
    if (!target) return;
    select(target.site, target.code);
    write("deskArea/" + target.site, "");
    write("deskFromLabel", true);
    void navigate({ to: "/ponds", replace: true });
  }, [target, select, write, navigate]);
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
