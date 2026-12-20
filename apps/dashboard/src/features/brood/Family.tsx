import { PondCode } from "@/components/PondCode";
import { useContext, useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { Reveal } from "@ui";
import { Context } from "@/app/context";
import { useJump } from "@/hooks/useJump";
import { useWorkspaceState } from "@/app/state";
import type { BroodSpawn, BroodVisit } from "@/api/types";
import { formatTime } from "@/lib/time";
import { formatted, latestEggs, type Profile } from "./records";

type Destination = { batch: string } | { pond: string };
function Jump({ to, children }: { to: Destination; children: ReactNode }) {
  const jump = useJump();
  return (
    <button
      className="brood-link"
      type="button"
      onClick={() => ("batch" in to ? jump.batch(to.batch) : jump.pond("annan", to.pond))}
    >
      {children} <ArrowUpRight size={14} aria-hidden="true" />
    </button>
  );
}
export function Reference({ to, children }: { to?: Destination; children: ReactNode }) {
  const app = useContext(Context);
  if (!app || !to) return <>{children}</>;
  // Never navigate to the first available batch when a stored ID is missing.
  const available =
    "batch" in to
      ? app.board.batches.some((b) => b.id === to.batch)
      : app.board.ponds.some((p) => p.site === "annan" && p.code === to.pond);
  return available ? <Jump to={to}>{children}</Jump> : <>{children}</>;
}

const status: Record<BroodSpawn["status"], string> = {
  spawned: "待確認孵化",
  hatched: "待分苗",
  distributed: "已分苗",
  ended: "已結束",
};

function SpawnRecord({ spawn: s, visit }: { spawn: BroodSpawn; visit?: BroodVisit }) {
  const { eggs, fertilityPct } = latestEggs(s);
  const countAt = s.readings?.find((r) => r.eggs !== undefined)?.at ?? s.spawnedAt;
  const rateAt = s.readings?.find((r) => r.fertilityPct !== undefined)?.at ?? s.spawnedAt;
  const distributed = s.status === "distributed";
  return (
    <div className="brood-offspring" id={"spawn-" + s.id}>
      <dl>
        <div>
          <dt>本次往返</dt>
          <dd>
            {visit?.from ? <PondCode site="annan" code={visit.from} /> : "原缸未記"} →{" "}
            <PondCode site="annan" code={s.pond} />
            {visit?.returnedAt && " · " + formatTime(visit.returnedAt) + " 回缸"}
          </dd>
        </div>
        <div>
          <dt>卵數</dt>
          <dd>
            {eggs === undefined ? "未記錄" : formatted(eggs) + " 顆 · " + formatTime(countAt)}
          </dd>
        </div>
        <div>
          <dt>受精率</dt>
          <dd>
            {fertilityPct === undefined
              ? "未記錄"
              : formatted(fertilityPct) + "% · " + formatTime(rateAt)}
          </dd>
        </div>
        {s.hatchedAt && (
          <div>
            <dt>孵化紀錄</dt>
            <dd>
              {formatTime(s.hatchedAt)}
              {s.n2 !== undefined && " · N2 估計 " + formatted(s.n2) + " 尾"}
            </dd>
          </div>
        )}
        {s.endedAt && (
          <div>
            <dt>結束紀錄</dt>
            <dd>
              {formatTime(s.endedAt)} · {s.reason || "未註明原因"}
            </dd>
          </div>
        )}
        {distributed && (
          <>
            <div>
              <dt>子代批次</dt>
              <dd>
                <Reference to={s.batchId ? { batch: s.batchId } : undefined}>
                  {s.name || "批次名稱未記錄"}
                </Reference>
              </dd>
            </div>
            <div>
              <dt>家系 / 代數</dt>
              <dd>
                {s.family || "—"} / {s.generation || "—"}
              </dd>
            </div>
            <div>
              <dt>分苗紀錄</dt>
              <dd>
                {s.distributedAt ? formatTime(s.distributedAt) : "時間未記錄"}
                {s.n5 !== undefined && " · N5 " + formatted(s.n5) + " 尾"}
              </dd>
            </div>
          </>
        )}
      </dl>
      {distributed && s.allocations.length > 0 && (
        <div className="brood-children">
          <span>分苗當時</span>
          {s.allocations.map((d) => (
            <span key={d.pond}>
              <PondCode site="annan" code={d.pond} /> · {formatted(d.count)} 尾
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function Family({ profile: p }: { profile: Profile }) {
  const [open, setOpen] = useWorkspaceState("brood:pairing:" + p.animal.id, "");
  const [shown, show] = useState(10);
  if (p.animal.sex === "M")
    return (
      <p className="brood-quiet">
        產卵單的父系欄只保留文字，無法由同名眼標確認這尾公蝦的配對與子代。
      </p>
    );
  if (!p.spawns.length)
    return <p className="brood-quiet">此個體尚無產卵登記。未產回缸可在個體歷程查詢。</p>;
  const visits = new Map(p.visits.map((v) => [v.id, v]));
  return (
    <section className="brood-pairings" aria-label="配對與子代紀錄">
      <p className="brood-quiet">依各次產卵登記列示。父系為原單文字，未核對公蝦身分。</p>
      {p.spawns.slice(0, shown).map((s) => {
        const active = open === s.id;
        return (
          <div key={s.id}>
            <button
              className="brood-parent"
              type="button"
              aria-expanded={active}
              aria-controls={active ? "spawn-" + s.id : undefined}
              onClick={() => setOpen(active ? "" : s.id)}
            >
              <span>
                <time dateTime={s.spawnedAt}>{s.spawnedAt.slice(0, 10)}</time>
                <small>
                  {formatTime(s.spawnedAt).slice(-5)} · <PondCode site="annan" code={s.pond} />
                </small>
              </span>
              <span>
                {s.method || "交配方式未記錄"}
                <small>父系 {s.father || "未記錄"}</small>
              </span>
              <span>
                {status[s.status]}
                {s.status === "distributed" && s.name && <small>{s.name}</small>}
              </span>
              <ChevronDown size={15} aria-hidden="true" />
            </button>
            <Reveal open={active}>
              <SpawnRecord spawn={s} visit={visits.get(s.visitId)} />
            </Reveal>
          </div>
        );
      })}
      {shown < p.spawns.length && (
        <button type="button" className="brood-link" onClick={() => show((n) => n + 10)}>
          較早產次（還有 {p.spawns.length - shown} 筆）
        </button>
      )}
    </section>
  );
}
