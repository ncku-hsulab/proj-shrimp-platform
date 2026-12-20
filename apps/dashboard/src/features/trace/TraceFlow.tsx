import { useEffect, useMemo, useRef, useState, type Ref, type KeyboardEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  CornerUpLeft,
  Droplets,
  ListEnd,
  Pause,
  Play,
  Sprout,
} from "lucide-react";
import { useReducedMotion } from "motion/react";
import type { Trace } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { collectEvents } from "@/api/export";
import { buildFlow, type Flow, type FlowNode } from "./flow";
import { placeFlow, nodeHeight, type PlacedNode } from "./layout";
import { FlowDetails } from "./FlowDetails";
import "./flow.css";

const icons = {
  stock: Sprout,
  pond: Droplets,
  exit: ListEnd,
  shipment: ArrowLeftRight,
  unlinked: CircleDashed,
};
function caution(node: FlowNode) {
  return !!node.issue || (node.shipment && node.shipment.sent !== node.shipment.received);
}

function Graph({ flow, batch }: { flow: Flow; batch: string }) {
  const [focus, setFocus] = useWorkspaceState("flow-focus/" + batch, "");
  const [paused, setPaused] = useWorkspaceState("flow-paused", false);
  const reduced = useReducedMotion();
  const scroller = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const size = () => setWidth(box.clientWidth);
    size();
    const observer = new ResizeObserver(size);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  const shape = useMemo(() => placeFlow(flow, width), [flow, width]);
  const { nodes, paths } = shape;
  const selected =
    nodes.find((n) => n.id === focus) ?? nodes.find((n) => n.id === flow.focus) ?? nodes[0];
  const index = nodes.indexOf(selected);
  const [position, setPosition] = useState(0);
  const goesRight = paths.some((p) => p.from === selected?.id && !p.reverse);
  useEffect(() => {
    const box = scroller.current;
    if (!box || !selected || !width) return;
    // Small screens should show two complete connected stops, not two
    // clipped neighbours around the selected one.
    const left =
      selected.column === 0
        ? 0
        : width < 500
          ? selected.x +
            (goesRight ? -shape.gutter : shape.nodeWidth - box.clientWidth + shape.gutter)
          : selected.x + (shape.nodeWidth - box.clientWidth) / 2;
    box.scrollTo({ left, behavior: position && !reduced ? "smooth" : "instant" });
  }, [goesRight, width, shape.nodeWidth, shape.gutter, selected, position, reduced]);

  function select(target: PlacedNode, keyboard = false) {
    setFocus(target.id);
    setPosition((n) => n + 1);
    if (keyboard) {
      scroller.current
        ?.querySelectorAll<HTMLButtonElement>(".flow-node")
        [nodes.indexOf(target)]?.focus();
    }
  }
  function onKey(e: KeyboardEvent) {
    const next = (
      {
        ArrowRight: index + 1,
        ArrowDown: index + 1,
        ArrowLeft: index - 1,
        ArrowUp: index - 1,
        Home: 0,
        End: nodes.length - 1,
      } as Record<string, number>
    )[e.key];
    if (typeof next !== "number") return;
    e.preventDefault();
    if (nodes[next]) select(nodes[next], true);
  }
  if (!selected) return <p className="fine">此批次尚無可查的流向。</p>;
  return (
    <>
      <div className="flow-bar">
        <div>
          <h3>分養流向</h3>
          <span className="fine">不含已轉個體的尾數</span>
        </div>
        <div className="flow-tools">
          <button
            type="button"
            aria-label="回到起點"
            title="回到起點"
            onClick={() => select(nodes[0])}
          >
            <CornerUpLeft size={16} />
          </button>
          {!reduced && (
            <button
              type="button"
              aria-label={paused ? "繼續流動" : "暫停流動"}
              title={paused ? "繼續流動" : "暫停流動"}
              onClick={() => setPaused((x) => !x)}
            >
              {paused ? <Play size={14} /> : <Pause size={14} />}
            </button>
          )}
          <button
            type="button"
            aria-label="上一個節點"
            disabled={index === 0}
            onClick={() => select(nodes[index - 1])}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            aria-label={"定位選取節點 " + (index + 1) + " / " + nodes.length}
            title="定位選取節點"
            onClick={() => select(selected)}
          >
            {index + 1} / {nodes.length}
          </button>
          <button
            type="button"
            aria-label="下一個節點"
            disabled={index === nodes.length - 1}
            onClick={() => select(nodes[index + 1])}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <section
        className="flow-scroll"
        ref={scroller}
        aria-label="批次流向圖"
        data-paused={paused || !!reduced}
      >
        <div className="flow-stage" style={{ width: shape.width, height: shape.height }}>
          <svg className="flow-wires" aria-hidden="true" width={shape.width} height={shape.height}>
            {paths.map((link, i) => {
              const hot = link.from === selected.id || link.to === selected.id;
              return (
                <g
                  key={link.eventId + "/" + link.from + "/" + link.to}
                  data-active={hot}
                  data-uncertain={link.uncertain}
                  data-return={link.reverse}
                >
                  <path className="flow-wire" d={link.path} />
                  {!link.uncertain && (
                    <path
                      className="flow-dot"
                      style={{ animationDelay: -(i % 5) * 0.51 + "s" }}
                      d={link.path}
                    />
                  )}
                  <path
                    className="flow-arrow"
                    d={"M " + (link.x - 8) + " " + (link.y - 3) + " l 5 3 -5 3"}
                  />
                </g>
              );
            })}
          </svg>
          {nodes.map((node) => {
            const Icon = icons[node.kind];
            const active = node.id === selected.id;
            return (
              <button
                key={node.id}
                type="button"
                aria-pressed={active}
                tabIndex={active ? 0 : -1}
                className="flow-node"
                data-kind={node.kind}
                data-site={node.location?.site}
                data-issue={!!caution(node)}
                style={{ left: node.x, top: node.y, width: shape.nodeWidth, height: nodeHeight }}
                onClick={() => select(node)}
                onKeyDown={onKey}
              >
                <span className="flow-emblem">
                  <Icon size={16} aria-hidden="true" />
                </span>
                <span className="flow-title">
                  <strong>{node.title}</strong>
                  <small>{node.caption}</small>
                </span>
                <span className="flow-value">{node.value}</span>
              </button>
            );
          })}
        </div>
      </section>
      <FlowDetails node={selected} batch={batch} key={selected.id} />
    </>
  );
}

export function TraceFlow({
  trace,
  batch,
  graphRef,
}: {
  trace: Trace;
  batch: string;
  graphRef: Ref<HTMLElement>;
}) {
  const { api, board } = useApp();
  const orders = useMemo(
    () => board.shipments.filter((s) => s.batchId === batch),
    [batch, board.shipments],
  );
  const verify =
    orders.some((s) => s.received !== undefined) || trace.legs.some((l) => l.reason === "receive");
  const filter = { batch, kind: "receive" };
  const receipts = useQuery({
    queryKey: ["events", filter, "trace-receipts"],
    queryFn: ({ signal }) => collectEvents(api, filter, signal),
    enabled: !!batch && verify,
  });
  const flow = useMemo(
    () => buildFlow(batch, trace, orders, receipts.data ?? []),
    [batch, trace, orders, receipts.data],
  );
  return (
    <section ref={graphRef} tabIndex={-1} className="flow-view" aria-label="批次分養關係">
      {verify && receipts.isLoading ? (
        <output className="flow-busy">核對簽收原單…</output>
      ) : (
        <Graph flow={flow} batch={batch} key={batch} />
      )}
      {receipts.isError && (
        <div role="alert" className="flow-caution">
          無法核對簽收原單。{" "}
          <button type="button" className="inline-link" onClick={() => void receipts.refetch()}>
            重試
          </button>
        </div>
      )}
    </section>
  );
}
