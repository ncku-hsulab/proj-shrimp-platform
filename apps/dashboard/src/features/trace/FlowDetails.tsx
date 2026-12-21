import { PondCode } from "@/components/PondCode";
import { Fragment, useEffect, useRef, useState } from "react";
import { ChevronRight, FileText, ArrowUpRight } from "lucide-react";
import type { Event, Leg, Shipment } from "@/api/types";
import { collectEvents } from "@/api/export";
import { useApp } from "@/app/context";
import { useJump } from "@/hooks/useJump";
import { fmt, pondName, sexNames, sites } from "@/lib/farm";
import { formatTime } from "@/lib/time";
import { movementLabels, signed, type FlowNode } from "./flow";

export function RecordLink({
  batch,
  leg,
  record,
  label,
}: {
  batch: string;
  leg?: Leg;
  record?: Event;
  label: string;
}) {
  const { client, api, inspect, notice } = useApp();
  const [pending, setPending] = useState(false);
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  async function open() {
    if (record) return inspect(record);
    if (!leg || pending) return;
    const session = api.signal();
    const day = leg.at.slice(0, 10);
    const filter = { batch, site: leg.site, from: day, to: day };
    setPending(true);
    try {
      const events = await client.fetchQuery({
        queryKey: ["events", filter, "trace-day"],
        queryFn: ({ signal }) => collectEvents(api, filter, signal),
      });
      if (!live.current || session.aborted) return;
      const original = events.find((e) => e.id === leg.eventId && !e.replacedBy);
      if (original) inspect(original);
      else {
        await client.invalidateQueries({ queryKey: ["trace", batch] });
        if (live.current && !session.aborted) notice("已核對批次，這筆原單目前無效。", "info");
      }
    } catch (error) {
      if (live.current && !session.aborted)
        notice(error instanceof Error ? error.message : "原單讀取失敗", "error");
    } finally {
      if (live.current) setPending(false);
    }
  }
  if (!record && !leg) return null;
  return (
    <button
      type="button"
      className="flow-document"
      aria-busy={pending}
      disabled={pending}
      onClick={() => void open()}
    >
      <FileText size={14} aria-hidden="true" />
      {pending ? "讀取中" : label}
    </button>
  );
}

function ShipmentDetail({
  node,
  shipment: s,
  batch,
}: {
  node: FlowNode;
  shipment: Shipment;
  batch: string;
}) {
  const diff = s.received === undefined ? undefined : s.received - s.sent;
  const receive = node.receipt?.data.receive;
  const reason = s.explanation || receive?.explanation;
  return (
    <>
      <div className="flow-caption">
        <h4>
          <PondCode site={s.source} code={s.pond}>
            {pondName(s.source, s.pond)}
          </PondCode>{" "}
          → {sites[s.target]}
          <span>
            <time dateTime={s.at}>{s.at.slice(0, 10)}</time>
          </span>
        </h4>
        <div>
          <RecordLink
            batch={batch}
            leg={node.entries.find((g) => g[0].eventId === s.id)?.[0]}
            label="移出原單"
          />
          <RecordLink batch={batch} record={node.receipt} label="簽收原單" />
        </div>
      </div>
      <div className="flow-numbers">
        <span>
          送出 <b>{fmt(s.sent)}</b> 尾
        </span>
        <span>
          實收{" "}
          {s.received === undefined ? (
            <b>待簽收</b>
          ) : (
            <>
              <b>{fmt(s.received)}</b> 尾
            </>
          )}
        </span>
        {diff !== undefined && (
          <span className={diff !== 0 ? "flow-caution" : undefined}>
            差額 <b>{signed(diff)}</b> 尾
          </span>
        )}
        {s.sentStage && (
          <span>
            移出階段 <b>{s.sentStage}</b>
          </span>
        )}
        {receive?.receivedStage && (
          <span>
            到池階段 <b>{receive.receivedStage}</b>
          </span>
        )}
      </div>
      {!!receive?.destinations?.length && (
        <p className="flow-distribution">
          {receive.destinations.map((d, i) => (
            <Fragment key={i}>
              {i > 0 && "　·　"}
              <PondCode site={s.target} code={d.pond} />
              {d.sex && d.sex !== "mixed" ? " " + sexNames[d.sex] : ""} {fmt(d.count)} 尾
            </Fragment>
          ))}
        </p>
      )}
      {reason && <p>差額說明　{reason}</p>}
      {s.note && <p>送方備註　{s.note}</p>}
      {s.received === undefined && <p>已扣除送方尾數。簽收後才列入收方池位。</p>}
      {s.received === 0 && <p>收方未分配池位。</p>}
    </>
  );
}

function Entry({ group, batch }: { group: Leg[]; batch: string }) {
  const leg = group[0];
  const debit = group.filter((l) => l.delta < 0);
  const credit = group.filter((l) => l.delta > 0);
  const list = (items: Leg[]) =>
    items.map((l, i) => (
      <Fragment key={i}>
        {i > 0 && "、"}
        <PondCode site={l.site} code={l.pond} />
        {l.sex !== "mixed" ? " " + (sexNames[l.sex as keyof typeof sexNames] ?? l.sex) : ""}{" "}
        {signed(l.delta)} 尾
      </Fragment>
    ));
  return (
    <div className="flow-entry">
      <time dateTime={leg.at}>{formatTime(leg.at)}</time>
      <span>{movementLabels[leg.reason] ?? leg.reason}</span>
      <span>
        {list(debit)}
        {debit.length > 0 && credit.length > 0 && " → "}
        {list(credit)}
      </span>
      <RecordLink leg={leg} batch={batch} label="查看原單" />
    </div>
  );
}

export function FlowDetails({ node, batch }: { node: FlowNode; batch: string }) {
  const { board } = useApp();
  const jump = useJump();
  const place = node.location;
  const pond = place && board.ponds.find((p) => p.site === place.site && p.code === place.pond);
  const entries = node.entries.toReversed();
  const entry = (group: Leg[]) => <Entry key={group[0].eventId} batch={batch} group={group} />;
  return (
    <section className="flow-detail" aria-label="節點明細" aria-live="polite">
      {node.shipment ? (
        <ShipmentDetail node={node} shipment={node.shipment} batch={batch} />
      ) : (
        <>
          <div className="flow-caption">
            <h4>
              {place ? (
                <PondCode site={place.site} code={place.pond}>
                  {pondName(place.site, place.pond)}
                </PondCode>
              ) : (
                node.title
              )}{" "}
              <span>{node.value}</span>
            </h4>
            {pond && place && (
              <button
                type="button"
                className="flow-document"
                onClick={() => jump.report(pond, place.cycleId)}
              >
                池期報表 <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            )}
          </div>
          {node.stay && (
            <p>
              首次登記 {node.stay.first.slice(0, 16).replace("T", " ")}　·　{entries.length} 筆異動
            </p>
          )}
          {entries.slice(0, 2).map(entry)}
          {entries.length > 2 && (
            <details className="flow-older">
              <summary>
                <ChevronRight size={14} aria-hidden="true" />
                其餘 {entries.length - 2} 筆異動
              </summary>
              {entries.slice(2).map(entry)}
            </details>
          )}
        </>
      )}
      {node.issue && <p className="flow-caution">{node.issue}</p>}
    </section>
  );
}
