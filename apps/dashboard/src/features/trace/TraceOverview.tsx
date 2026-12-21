import { PondCode } from "@/components/PondCode";
import { useRef } from "react";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import type { Batch, Trace } from "@/api/types";
import { useJump } from "@/hooks/useJump";
import { fmt, pondName } from "@/lib/farm";
import { TraceFlow } from "./TraceFlow";
import { shipmentState } from "./flow";

export function TraceOverview({ trace, batch }: { trace: Trace; batch: Batch }) {
  const { board } = useApp();
  const jump = useJump();
  const graph = useRef<HTMLElement>(null);
  const id = batch.id ?? "";
  const [, setFocus] = useWorkspaceState("flow-focus/" + id, "");
  const current = trace.stays.filter((s) => s.count > 0).sort((a, b) => b.count - a.count);
  const total = current.reduce((sum, s) => sum + s.count, 0);
  const transfers = board.shipments.filter((s) => s.batchId === id && s.received !== s.sent);
  return (
    <>
      <section className="trace-balance">
        <div className="trace-tally">
          <h3>群體去向</h3>
          <span>在池帳列 · {current.length} 池</span>
          <strong>
            {fmt(total)} <small>尾</small>
          </strong>
        </div>
        <div className="trace-places">
          {current.map((s) => {
            const pond = board.ponds.find((p) => p.site === s.site && p.code === s.pond);
            return (
              <button
                type="button"
                key={s.cycleId}
                disabled={!pond}
                title="查看池期報表"
                onClick={() => pond && jump.report(pond, s.cycleId)}
              >
                <PondCode site={s.site} code={s.pond}>
                  {pondName(s.site, s.pond)}
                </PondCode>
                <i aria-hidden="true">
                  <i style={{ width: (100 * s.count) / total + "%" }} />
                </i>
                <b>{fmt(s.count)} 尾</b>
                <ArrowUpRight size={14} />
              </button>
            );
          })}
          {!current.length && <p className="fine">目前沒有在池的群體尾數</p>}
          {transfers.map((s) => (
            <button
              type="button"
              className="trace-transfer"
              key={s.id}
              onClick={() => {
                setFocus("shipment/" + s.id);
                graph.current?.focus({ preventScroll: true });
                graph.current?.scrollIntoView({
                  block: "start",
                  behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
                    ? "instant"
                    : "smooth",
                });
              }}
            >
              <span>
                移交 · <PondCode site={s.source} code={s.pond} /> · {s.at.slice(0, 10)}
              </span>
              <b>{shipmentState(s)}</b>
              <ChevronRight size={14} />
            </button>
          ))}
        </div>
      </section>
      <TraceFlow graphRef={graph} trace={trace} batch={id} />
    </>
  );
}
