import { useState, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { Button, Field } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { useJump } from "@/hooks/useJump";
import { dayCount, localSecond, defaultSnapshot, timestamp, today, formatTime } from "@/lib/time";
import { formatPH } from "@/lib/water";
import { balance, fmt, getBatch, statusNames } from "@/lib/farm";
import { SitePicker, Status } from "@/components/FarmControls";
import { Problem, Loading } from "@/components/States";
import { MapFrame } from "./MapFrame";
import "./overview.css";

function relative(days: number, anchor = new Date()) {
  return localSecond(new Date(anchor.getTime() - 86400000 * days));
}
export function History() {
  const navigate = useNavigate();
  const { site, select, selected, queries, board } = useApp();
  const [time, change] = useWorkspaceState("snapshotTime", defaultSnapshot);
  const [draft, setDraft] = useState(time);
  const [pending, setPending] = useState(false);
  const aside = useRef<HTMLDivElement>(null);
  const jump = useJump();
  const query = useQuery(queries.history(site, timestamp(time)));
  const snapshot = query.data;
  const prior = snapshot?.ponds.find((p) => p.code === selected.code);
  const now = localSecond();
  function focus(value: string) {
    if (value && value <= now) {
      change(value);
      setDraft(value);
      setPending(false);
    }
  }
  function choose(code: string) {
    select(site, code);
    if (matchMedia("(max-width:960px)").matches) aside.current?.scrollIntoView({ block: "start" });
  }
  const days = Math.min(180, Math.max(0, dayCount(draft || time)));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>場域回看</h1>
          <p>唯讀 · 依發生時間重建，採用最新更正。</p>
        </div>
        <div className="actions">
          <SitePicker />
          <Button onClick={() => void navigate({ to: "/" })}>
            <ArrowLeft size={16} />
            回到即時總覽
          </Button>
        </div>
      </div>
      <form
        className="panel playback"
        onSubmit={(e) => {
          e.preventDefault();
          focus(draft);
        }}
      >
        <Field label="回看時間（台北）">
          <input
            type="datetime-local"
            name="at"
            step={1}
            value={draft}
            required
            max={now}
            min="1900-01-01T00:00"
            onChange={(e) => {
              setDraft(e.target.value);
              setPending(true);
            }}
          />
        </Field>
        <div className="actions">
          <Button
            className="icon-btn"
            aria-label="前一天"
            onClick={() => focus(relative(1, new Date(timestamp(time))))}
          >
            <ChevronLeft size={16} />
          </Button>
          <Button
            className="icon-btn"
            aria-label="後一天"
            disabled={time.slice(0, 10) === today()}
            onClick={() => focus([relative(-1, new Date(timestamp(time))), now].sort()[0])}
          >
            <ChevronRight size={16} />
          </Button>
          <Button type="submit" variant="primary" disabled={!pending}>
            查詢
          </Button>
        </div>
        <div className="slider-time">
          <div className="split">
            <span>半年前</span>
            <b>{days ? days + " 天前" : "今日"}</b>
            <span>今天</span>
          </div>
          <input
            type="range"
            aria-label="回看天數"
            min={0}
            max={180}
            value={180 - days}
            onChange={(e) => {
              setDraft(relative(180 - Number(e.target.value)));
              setPending(true);
            }}
            onPointerUp={(e) => focus(relative(180 - Number(e.currentTarget.value)))}
            onKeyUp={(e) => focus(relative(180 - Number(e.currentTarget.value)))}
          />
        </div>
      </form>
      {snapshot && prior ? (
        <div className="overview-grid">
          <section className="panel overview-primary">
            <div className="plan-head">
              <h2>
                <Clock3 size={18} /> {snapshot.at.slice(0, 19).replace("T", " ")}
              </h2>
              <div className="legend">
                {(["active", "empty", "holding", "disabled"] as const).map((status) => (
                  <span key={status}>
                    <i className={status} /> {statusNames[status]}{" "}
                    <strong>{snapshot.ponds.filter((p) => p.status === status).length}</strong>
                  </span>
                ))}
              </div>
            </div>
            <MapFrame history key={site} ponds={snapshot.ponds} pick={choose}>
              <span>回看所選時刻 · 歷史資料只供查閱</span>
            </MapFrame>
          </section>
          <aside ref={aside} className="panel desktop-detail">
            <div className="pond-id">
              <div className="split">
                <span className="zone-name">{prior.zone}</span>
                <Status pond={prior} />
              </div>
              <div className="split">
                <h2>{prior.code}</h2>
                <span className="fine">當時池況</span>
              </div>
            </div>
            <div className="pond-section stack">
              <h3>當時的占池紀錄</h3>
              {prior.holdings.map((h) => (
                <div key={h.batchId + h.sex} className="split">
                  <button
                    type="button"
                    className="inline-link"
                    onClick={() => jump.batch(h.batchId)}
                  >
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
                <dt>最近水質</dt>
                <dd>{prior.waterAt ? formatTime(prior.waterAt) : "—"}</dd>
                <dt>水溫</dt>
                <dd>{fmt(prior.water?.temperature)} °C</dd>
                <dt>溶氧</dt>
                <dd>{fmt(prior.water?.oxygen)} mg/L</dd>
                <dt>pH</dt>
                <dd>{formatPH(prior.water)}</dd>
              </dl>
            </div>
            <div className="pond-section stack">
              <h3>當時在途 · {snapshot.pending.length} 筆</h3>
              {snapshot.pending.map((s) => (
                <div key={s.id}>
                  <div className="split">
                    <button
                      className="inline-link"
                      type="button"
                      onClick={() => jump.batch(s.batchId)}
                    >
                      {getBatch(board, s.batchId)?.name}
                    </button>
                    <span>{fmt(s.sent)} 尾</span>
                  </div>
                  <p className="fine">
                    {s.source === site ? "送出" : "待收"} · {s.pond} · {formatTime(s.at)}
                  </p>
                </div>
              ))}
            </div>
            <div className="pond-section stack">
              <h3>與現在相比</h3>
              <p>
                目前{statusNames[selected.status]}，帳面 {fmt(balance(selected))} 尾。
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
          </aside>
        </div>
      ) : query.error ? (
        <Problem error={query.error} retry={() => void query.refetch()} />
      ) : (
        <Loading label="重建場域" />
      )}
    </>
  );
}
