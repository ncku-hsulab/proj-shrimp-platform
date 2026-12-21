import { PondCode } from "@/components/PondCode";
import { ReplayArchive } from "./ReplayArchive";
import type { Pond, Snapshot } from "@/api/types";
import { Button } from "@ui";
import { useApp } from "@/app/context";
import { useJump } from "@/hooks/useJump";
import { balance, fmt, getBatch, statusNames } from "@/lib/farm";
import { formatPH } from "@/lib/water";
import { formatTime } from "@/lib/time";
import { pendingInventory } from "./inventory";
import { Status } from "@/components/FarmControls";

export function AtTime({
  snapshot,
  prior,
  compact,
  onJump,
}: {
  snapshot: Snapshot;
  prior: Pond;
  compact: boolean;
  onJump: (value: Date) => void;
}) {
  const { board, selected, site, user } = useApp();
  const jump = useJump();
  const pending = pendingInventory(user.archive, prior);
  return (
    <aside className="at-time" aria-label="歷史池況">
      {compact && <p className="as-of">{formatTime(snapshot.at)}（台北）</p>}
      <div className="pond-id">
        <div className="split">
          <span className="zone-name">{prior.zone}</span>
          {pending ? "存量待核" : <Status pond={prior} />}
        </div>
        {!compact && (
          <div className="split">
            <h2>{prior.code}</h2>
            <time className="fine">{formatTime(snapshot.at)}</time>
          </div>
        )}
      </div>
      {user.archive && <ReplayArchive snapshot={snapshot} pond={prior.code} onJump={onJump} />}
      {!pending && (
        <div className="pond-section stack">
          <h3>當時的占池紀錄</h3>
          {prior.holdings.map((h) => (
            <div key={h.batchId + h.sex} className="split">
              <button type="button" className="inline-link" onClick={() => jump.batch(h.batchId)}>
                {getBatch(board, h.batchId)?.name}
              </button>
              <span>{fmt(h.count)} 尾</span>
            </div>
          ))}
          {prior.tagged > 0 && <p>已上眼標 {prior.tagged} 尾</p>}
          {!balance(prior) && <p className="muted">此時點沒有在池群體或個體紀錄。</p>}
          <dl className="definition">
            <dt>帳面尾數</dt>
            <dd>{fmt(balance(prior))} 尾</dd>
            <dt>當日投餵</dt>
            <dd>{prior.todayFeeds ? prior.todayFeeds + " 筆" : "未登記"}</dd>
            {prior.waterAt && (
              <>
                <dt>最近水質</dt>
                <dd>{formatTime(prior.waterAt)}</dd>
              </>
            )}
            {prior.water?.temperature != null && (
              <>
                <dt>水溫</dt>
                <dd>{fmt(prior.water.temperature)} °C</dd>
              </>
            )}
            {prior.water?.oxygen != null && (
              <>
                <dt>溶氧</dt>
                <dd>{fmt(prior.water.oxygen)} mg/L</dd>
              </>
            )}
            {prior.water && formatPH(prior.water) !== "—" && (
              <>
                <dt>pH</dt>
                <dd>{formatPH(prior.water)}</dd>
              </>
            )}
          </dl>
        </div>
      )}
      {snapshot.pending.length > 0 && (
        <div className="pond-section stack">
          <h3>全場在途 · {snapshot.pending.length} 筆</h3>
          {snapshot.pending.map((s) => (
            <div key={s.id}>
              <div className="split">
                <button className="inline-link" type="button" onClick={() => jump.batch(s.batchId)}>
                  {getBatch(board, s.batchId)?.name}
                </button>
                <span>{fmt(s.sent)} 尾</span>
              </div>
              <p className="fine">
                {s.source === site ? "送出" : "待收"} · <PondCode site={s.source} code={s.pond} /> ·{" "}
                {formatTime(s.at)}
              </p>
            </div>
          ))}
        </div>
      )}
      {(!pending || !pendingInventory(user.archive, selected)) && (
        <div className="pond-section stack">
          <h3>與現在相比</h3>
          <p>
            {pendingInventory(user.archive, selected) ? (
              "目前盤點待核。"
            ) : (
              <>
                目前{statusNames[selected.status]}，帳面 {fmt(balance(selected))} 尾。
              </>
            )}
          </p>
          {prior.cycleId && selected.cycleId && prior.cycleId !== selected.cycleId && (
            <p className="warning">已經換期，兩次數量屬不同養殖期。</p>
          )}
          {prior.cycleId && (
            <Button onClick={() => jump.report(selected, prior.cycleId)}>
              查看當時池期的完整報表
            </Button>
          )}
        </div>
      )}
      <p className="fine">
        {pending ? "缺少當時的放養或移入紀錄，無法確認存量。" : "依發生時間重建，採用最新更正。"}
      </p>
    </aside>
  );
}
