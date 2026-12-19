import { useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  MoveRight,
  PackageCheck,
  Plus,
  Truck,
} from "lucide-react";
import { Button, Dialog, Field } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { bases, fmt, getBatch, sites, writable } from "@/lib/farm";
import { formatTime } from "@/lib/time";
import { Segments, SearchBox } from "@/components/FarmControls";
import { Empty } from "@/components/States";
import { useJump } from "@/hooks/useJump";
import type { Shipment } from "@/api/types";
import "./exchange.css";

type Stage = "all" | "waiting" | "received" | "difference";
export function Transfers() {
  const { board, user, site, selected, edit } = useApp();
  const [stage, setStage] = useWorkspaceState<Stage>("exchangeStage", "all");
  const [search, setSearch] = useWorkspaceState("exchangeQuery", "");
  const [send, setSend] = useState(false);
  const candidates = board.ponds.filter(
    (p) => p.status === "active" && p.holdings.length && writable(user, p.site),
  );
  const [from, choose] = useState("");
  const origin =
    candidates.find((p) => p.code === (from || selected.code)) ??
    candidates.find((p) => p.site === site) ??
    candidates[0];
  const shipments = useMemo(
    () =>
      board.shipments.filter((v) => {
        const b = getBatch(board, v.batchId);
        const text = [
          b?.name,
          b?.family,
          v.pond,
          v.sender,
          sites[v.source],
          sites[v.target],
          v.note,
          ...(v.receipt?.destinations.map((d) => d.pond) ?? []),
        ].join(" ");
        if (!text.toLowerCase().includes(search.trim().toLowerCase())) return false;
        return (
          stage === "all" ||
          (stage === "waiting"
            ? v.received === undefined
            : stage === "received"
              ? v.received !== undefined
              : v.received !== undefined && v.sent !== v.received)
        );
      }),
    [board, search, stage],
  );
  const waiting = board.shipments.filter((s) => s.received === undefined).length;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>跨場交接</h1>
          <p>送方記移出尾數，收方確認實收後再分池。兩筆數字都會保留。</p>
        </div>
        {user.role !== "viewer" && (
          <Button variant="primary" onClick={() => setSend(true)}>
            <Plus size={17} />
            建立送出單
          </Button>
        )}
      </div>
      <div className="exchange-tools split wrap">
        <Segments
          name="交接單狀態"
          value={stage}
          choose={setStage}
          items={[
            { value: "all", label: "全部" },
            { value: "waiting", label: "待簽收 " + waiting },
            { value: "received", label: "已簽收" },
            { value: "difference", label: "有差額" },
          ]}
        />
        <SearchBox value={search} onChange={setSearch} placeholder="搜尋池位、批次或登記人" />
      </div>
      <div className="stack exchange-list">
        {shipments.map((s) => (
          <ShipmentView key={s.id} shipment={s} />
        ))}
        {!shipments.length && (
          <div className="panel">
            <Empty title="沒有相符的交接單" detail="可切換狀態或清除搜尋條件。" />
          </div>
        )}
      </div>
      <Dialog
        open={send}
        onOpenChange={setSend}
        title="選擇送出來源"
        description="送出時先核對來源池與群體，收方到貨後再簽收。"
        footer={
          <>
            <Button onClick={() => setSend(false)}>取消</Button>
            <Button
              variant="primary"
              disabled={!origin}
              onClick={() => {
                setSend(false);
                edit({ pond: origin, kind: "move", send: true });
              }}
            >
              填寫送出單 <ArrowRight size={15} />
            </Button>
          </>
        }
      >
        {origin ? (
          <Field label="來源池缸" required>
            <select value={origin.code} onChange={(e) => choose(e.target.value)}>
              {candidates.map((p) => (
                <option key={p.code} value={p.code}>
                  {sites[p.site]} · {p.code} · {p.holdings.length} 批
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Empty title="目前沒有可送出的群體" detail="請先在來源場放養或分配育苗。" />
        )}
      </Dialog>
    </>
  );
}
function ShipmentView({ shipment: s }: { shipment: Shipment }) {
  const { board, user, edit } = useApp();
  const jump = useJump();
  const [issue, setIssue] = useState("");
  const batch = getBatch(board, s.batchId);
  const pending = s.received === undefined;
  const difference = (s.received ?? s.sent) - s.sent;
  function accept() {
    const options = board.ponds.filter(
      (p) => p.site === s.target && (p.status === "active" || p.status === "empty"),
    );
    const pond = options.find((p) => p.status === "empty") ?? options[0];
    if (!pond) {
      setIssue("收方目前無可接收池位");
      return;
    }
    edit({ pond, kind: "receive", shipment: s });
  }
  return (
    <article className="panel shipment">
      <div className="ship-head split wrap">
        <div className="row">
          <span className={"chip " + (pending ? "todo" : "good")}>
            {pending ? <Truck size={15} /> : <Check size={15} />}
            {pending ? "待簽收" : "已簽收"}
          </span>
          <h2>
            <button type="button" className="inline-link" onClick={() => jump.batch(s.batchId)}>
              {batch?.name}
              <ArrowUpRight size={15} />
            </button>
          </h2>
        </div>
        <div className="fine">
          送出於 {s.at.slice(0, 16).replace("T", " ")} · {s.sender}
        </div>
      </div>
      <div className="ship-flow">
        <div>
          <h3>
            {sites[s.source]} · {s.pond}
          </h3>
          <div>
            <strong>{fmt(s.sent)}</strong> 尾
          </div>
          <p>{bases[s.basis as keyof typeof bases]}送出</p>
        </div>
        <MoveRight size={23} className="ship-arrow" />
        <div>
          <h3>{sites[s.target]}</h3>
          <div>
            <strong>{fmt(s.received)}</strong> {pending ? "待確認" : "尾"}
          </div>
          <p>
            {s.receiver && s.arrivedAt ? formatTime(s.arrivedAt) + " · " + s.receiver : "尚未簽收"}
          </p>
        </div>
        <div className="ship-side">
          {pending ? (
            writable(user, s.target) ? (
              <Button onClick={accept} variant="primary">
                <PackageCheck size={17} />
                簽收與分池
              </Button>
            ) : (
              <span className="fine">等待收方簽收</span>
            )
          ) : (
            <>
              <span className="fine">實收 − 送出</span>
              <b className={difference ? "difference" : ""}>
                {difference > 0 ? "+" : ""}
                {fmt(difference)} 尾
              </b>
            </>
          )}
        </div>
      </div>
      {s.note || s.explanation || s.receipt?.destinations.length || issue ? (
        <div className="ship-foot">
          {s.receipt?.destinations.map((row, i) => (
            <button
              key={i}
              className="inline-link"
              type="button"
              onClick={() => jump.pond(s.target, row.pond)}
            >
              {row.pond} · {fmt(row.count)} 尾 <ArrowUpRight size={14} />
            </button>
          ))}
          {s.note && <span>送方備註　{s.note}</span>}
          {s.explanation && <span>差額說明　{s.explanation}</span>}
          {issue && <span role="alert">{issue}</span>}
        </div>
      ) : null}
    </article>
  );
}
