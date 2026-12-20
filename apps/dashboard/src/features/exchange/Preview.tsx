import { PondCode } from "@/components/PondCode";
import {
  Activity,
  ArrowUpRight,
  ChevronUp,
  Clock3,
  MoveRight,
  PackageCheck,
  X,
} from "lucide-react";
import { motion, useIsPresent, useReducedMotion } from "motion/react";
import { Button } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { useJump } from "@/hooks/useJump";
import { fmt, sexNames, sites, writable } from "@/lib/farm";
import { acceptsShipment } from "./shipment";
import { countBasis, type Order } from "./orders";

type Props = { order: Order; close: () => void; pin: () => void };

function Distribution({ order }: { order: Order }) {
  const { shipment: s, destinations } = order;
  const jump = useJump();
  if (s.received === undefined) return null;
  if (s.received === 0) return <p className="exchange-note">零實收，未分配池位。</p>;
  if (!destinations.length)
    return <p className="exchange-note">分池資料與實收尚未核對，請查閱原單。</p>;
  return (
    <section className="exchange-destinations">
      <h3>
        分池去向 <small>{new Set(destinations.map((d) => d.pond)).size} 池</small>
      </h3>
      {destinations.map((d, i) => (
        <button type="button" key={i} onClick={() => jump.pond(s.target, d.pond)}>
          <span>
            <PondCode site={s.target} code={d.pond} /> <ArrowUpRight size={14} aria-hidden="true" />
          </span>
          <small>{d.sex ? sexNames[d.sex] : ""}</small>
          <b>{fmt(d.count)} 尾</b>
        </button>
      ))}
    </section>
  );
}

function Receive({ order, pin }: Pick<Props, "order" | "pin">) {
  const { board, user, edit, site } = useApp();
  const { shipment: s } = order;
  // The editor uses an actual pond as site context. It must never preselect
  // that pond as a destination, even if it is the only one on this site.
  const context = board.ponds.find((p) => p.site === s.target);
  if (site !== s.target || !writable(user, s.target))
    return (
      <p className="exchange-note">
        <Clock3 size={15} /> 等待收方簽收
      </p>
    );
  if (!context) return <p className="exchange-note">查無收方池位資料，請先同步場況。</p>;
  return (
    <>
      {!board.ponds.some((p) => acceptsShipment(p, s.target)) && (
        <p className="exchange-note">收方目前無可分配的池位。若確認零實收，仍可簽收並註明原因。</p>
      )}
      <Button
        variant="primary"
        className="exchange-primary"
        onClick={() => {
          pin();
          edit({ pond: context, kind: "receive", shipment: s });
        }}
      >
        <PackageCheck size={16} aria-hidden="true" />
        簽收與分池
      </Button>
    </>
  );
}

export function Preview({ order, close, pin }: Props) {
  const { shipment: s, batch, delta, receipt, reason, sentAt, arrivedAt } = order;
  const jump = useJump();
  const pending = delta === undefined;
  const live = useIsPresent();
  const reduced = useReducedMotion();
  const [, focusTrace] = useWorkspaceState("flow-focus/" + s.batchId, "");
  const track = () => {
    focusTrace("shipment/" + s.id);
    jump.batch(s.batchId);
  };
  const sex = Object.hasOwn(sexNames, s.sex) ? sexNames[s.sex as keyof typeof sexNames] : "—";
  return (
    <motion.article
      className="shipment"
      id={"exchange-" + s.id}
      inert={!live}
      aria-label="交接明細"
      initial={reduced ? false : { opacity: 0, y: 5 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0 : live ? 0.19 : 0.08, ease: [0.2, 0.75, 0.25, 1] }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          close();
        }
      }}
    >
      <header className="exchange-detail-head">
        <h2>{batch?.name || "未記錄批次"}</h2>
        <span data-pending={pending}>{pending ? "待簽收" : "已簽收"}</span>
        <button type="button" aria-label="收合交接明細" onClick={close}>
          <X size={17} />
        </button>
      </header>
      <div className="exchange-comparison">
        <div>
          <div>
            {sites[s.source]} ·{" "}
            <button type="button" onClick={() => jump.pond(s.source, s.pond)}>
              <PondCode site={s.source} code={s.pond} />
              <ArrowUpRight size={13} aria-hidden="true" />
            </button>
          </div>
          <p>送出</p>
          <b>
            {fmt(s.sent)} <small>尾</small>
          </b>
          <p>
            {countBasis(s.basis)}
            {s.sentStage && " · 移出階段 " + s.sentStage}
          </p>
        </div>
        <MoveRight size={20} aria-hidden="true" />
        <div>
          <div>{sites[s.target]}</div>
          <p>實收</p>
          <b>
            {pending ? (
              "—"
            ) : (
              <>
                {fmt(s.received)} <small>尾</small>
              </>
            )}
          </b>
          <p>
            {pending ? "待收方確認" : countBasis(receipt?.basis)}
            {s.received !== 0 && receipt?.receivedStage && " · 到池階段 " + receipt.receivedStage}
          </p>
        </div>
      </div>
      {!pending && (
        <div className="exchange-delta" data-difference={delta !== 0}>
          <div>
            <span>差額（實收 − 送出）</span>
            <b>
              {delta > 0 ? "+" : ""}
              {fmt(delta)} 尾
            </b>
          </div>
          {(reason || delta !== 0) && (
            <p>
              <span>差額說明</span> {reason || "未填寫"}
            </p>
          )}
        </div>
      )}
      <Distribution order={order} />
      <dl className="exchange-facts">
        <div>
          <dt>送出</dt>
          <dd>
            {sentAt} · {s.sender}
          </dd>
        </div>
        {!pending && (
          <div>
            <dt>簽收</dt>
            <dd>{[arrivedAt, s.receiver].filter(Boolean).join(" · ") || "未記錄"}</dd>
          </div>
        )}
        <div>
          <dt>家系 / 代數</dt>
          <dd>
            {batch?.family || "—"} / {batch?.generation || "—"}
          </dd>
        </div>
        <div>
          <dt>母蝦眼標</dt>
          <dd>{batch?.mother || "—"}</dd>
        </div>
        {batch?.genes && (
          <div>
            <dt>基因</dt>
            <dd>{batch.genes}</dd>
          </div>
        )}
        <div>
          <dt>移出群體</dt>
          <dd>{sex}</dd>
        </div>
        {s.note && (
          <div>
            <dt>送方備註</dt>
            <dd>{s.note}</dd>
          </div>
        )}
        <div className="exchange-reference">
          <dt>交接單號</dt>
          <dd>{s.id}</dd>
        </div>
      </dl>
      <footer>
        {pending && <Receive order={order} pin={pin} />}
        <div className="exchange-links">
          {batch && (
            <button type="button" onClick={track}>
              <Activity size={15} aria-hidden="true" />
              批次追溯
            </button>
          )}
          <button type="button" onClick={() => jump.records({ batch: s.batchId })}>
            相關紀錄 <ArrowUpRight size={14} aria-hidden="true" />
          </button>
          <button className="exchange-fold" type="button" aria-label="收合交接明細" onClick={close}>
            收合 <ChevronUp size={14} />
          </button>
        </div>
      </footer>
    </motion.article>
  );
}
