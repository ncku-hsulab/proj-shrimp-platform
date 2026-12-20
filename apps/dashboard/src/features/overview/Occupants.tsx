import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { useApp } from "@/app/context";
import { useJump } from "@/hooks/useJump";
import { balance, fmt, getBatch, sexNames } from "@/lib/farm";
import { localInput } from "@/lib/time";
import { firstArrival } from "./firstArrival";
import { currentStay, elapsedDays, hatchAge } from "./residence";

const stamp = (at: string) => localInput(new Date(at)).replace("T", " ");

function useResidence(id: string) {
  const { board, selected: p, queries } = useApp();
  const { data } = useQuery(queries.trace(id));
  const brood = useQuery({ ...queries.brood(), enabled: !!data?.fromSpawn });
  const hatched = data?.fromSpawn
    ? brood.data?.spawns.find((s) => s.batchId === id)?.hatchedAt
    : undefined;
  const count = p.holdings.reduce((n, h) => (h.batchId === id ? n + h.count : n), 0);
  const current = currentStay(data?.legs ?? [], p.cycleId);
  const stay = current?.count === count ? current : undefined;
  return {
    first: firstArrival(data, p.cycleId),
    stay,
    days: elapsedDays(stay?.entered, board.now),
    hatched,
    age: hatchAge(hatched, board.now, stay?.entered),
  };
}

function SingleStay({ id }: { id: string }) {
  const { days, age, stay } = useResidence(id);
  if (!stay || days === undefined) return <div className="stay-summary" aria-hidden />;
  return (
    <div className="stay-summary">
      <time dateTime={stay.entered}>{stamp(stay.entered).slice(0, 10)} 入池</time>
      <span>在池第 {days + 1} 天</span>
      {age !== undefined ? <span>蝦齡 {age} 日</span> : <small>蝦齡待確認</small>}
    </div>
  );
}

export function StaySummary() {
  const { selected: p } = useApp();
  const ids = [...new Set(p.holdings.map((h) => h.batchId))];
  if (ids.length === 1 && ids[0]) return <SingleStay id={ids[0]} />;
  return null;
}

function Holding({ id }: { id: string }) {
  const { board, selected: p } = useApp();
  const batch = getBatch(board, id);
  const groups = p.holdings.filter((h) => h.batchId === id);
  const jump = useJump();
  const { first, stay, days, age, hatched } = useResidence(id);
  return (
    <div className="current-lot">
      <button type="button" onClick={() => jump.batch(id)}>
        <span>
          {batch?.name ?? id} <ArrowUpRight size={12} />
        </span>
        <span>
          {groups
            .map((h) => (h.sex === "mixed" ? "" : sexNames[h.sex] + " ") + fmt(h.count) + " 尾")
            .join(" · ")}
        </span>
      </button>
      <dl>
        {stay && days !== undefined && first?.at !== stay.entered && (
          <div>
            <dt>本次入池</dt>
            <dd>
              <time dateTime={stay.entered}>{stamp(stay.entered)}</time> · 在池第 {days + 1} 天
            </dd>
          </div>
        )}
        {stay && stay.entered !== stay.latest && (
          <div>
            <dt>最近補入</dt>
            <dd>
              <time dateTime={stay.latest}>{stamp(stay.latest)}</time>
            </dd>
          </div>
        )}
        {age !== undefined && hatched ? (
          <div>
            <dt>孵化</dt>
            <dd>
              <time dateTime={hatched}>{stamp(hatched)}</time> · 蝦齡 {age} 日
            </dd>
          </div>
        ) : (
          <div>
            <dt>蝦齡</dt>
            <dd>待確認</dd>
          </div>
        )}
        {first && (
          <div>
            <dt>首次入池</dt>
            <dd>
              <time dateTime={first.at}>{stamp(first.at)}</time> · {fmt(first.count)} 尾
              {first.at === stay?.entered && days !== undefined && <> · 在池第 {days + 1} 天</>}
            </dd>
          </div>
        )}
        {[
          ["家系", [batch?.family, batch?.generation].filter(Boolean).join(" · ")],
          ["母蝦眼標", batch?.mother],
          ["基因", batch?.genes],
        ].map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ),
        )}
      </dl>
    </div>
  );
}

export function Occupants() {
  const { selected: p } = useApp();
  const jump = useJump();
  const batches = [...new Set(p.holdings.map((h) => h.batchId))];
  return (
    <div className="occupants">
      {batches.map((id) => (
        <Holding key={id} id={id} />
      ))}
      {!!p.tagged && (
        <button onClick={() => jump.tag(p.code)} type="button">
          <span>
            已標記個體
            <ArrowUpRight size={12} />
          </span>
          <span>{p.tagged} 尾</span>
        </button>
      )}
      {!balance(p) && <p className="fine">帳面尾數已歸零，可核對清池。</p>}
    </div>
  );
}
