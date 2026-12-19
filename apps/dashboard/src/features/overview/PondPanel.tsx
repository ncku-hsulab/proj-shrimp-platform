import { lazy, Suspense, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  ChevronRight,
  Plus,
  Activity,
  QrCode,
  ClipboardCheck,
  Droplets,
} from "lucide-react";
import { Button } from "@ui";
import { useApp } from "@/app/context";
import { latestReadings } from "@/lib/water";
import { useJump } from "@/hooks/useJump";
import { balance, fmt, getBatch, sexNames, writable } from "@/lib/farm";
import { dayCount, formatTime } from "@/lib/time";
import { Status } from "@/components/FarmControls";
import { Problem } from "@/components/States";
import { EventLine } from "@/features/ledger/EventLine";
import { Measurements } from "./Measurements";
import { QuickActions } from "./QuickActions";

const PondLabel = lazy(() => import("./PondLabel"));

function Occupants() {
  const { board, selected: p } = useApp();
  const jump = useJump();
  return (
    <div className="occupants">
      {p.holdings.map((h) => (
        <button key={h.batchId + h.sex} onClick={() => jump.batch(h.batchId)} type="button">
          <span>
            {getBatch(board, h.batchId)?.name}
            <ArrowUpRight size={12} />
          </span>
          <span>
            {h.sex !== "mixed" && sexNames[h.sex] + " · "}
            {fmt(h.count)} 尾
          </span>
        </button>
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

export function PondPanel({ rounds }: { rounds?: () => void }) {
  const { board, selected: p, site, user, edit, queries } = useApp();
  const jump = useJump();
  const [label, show] = useState(false);
  const { data, error, refetch } = useQuery(queries.pond(site, p.code));
  const open = p.status === "active" || p.status === "holding";
  const allowed = writable(user, site);
  const water = latestReadings(
    data?.water ?? (p.water && p.waterAt ? [{ data: p.water, at: p.waterAt }] : []),
  );
  const mixedTimes = water.some((v) => v.at && v.at !== p.waterAt);
  return (
    <aside className="pond-panel" aria-label="池缸詳情">
      <Suspense fallback={null}>{label && <PondLabel close={() => show(false)} />}</Suspense>
      <div className="pond-summary" key={p.code}>
        <div className="split inspector-location">
          <span>{p.zone}</span>
          <Status pond={p} />
        </div>
        <div className="inspector-id">
          <h2 aria-live="polite">{p.code}</h2>
          <Button
            variant="ghost"
            size="sm"
            className="icon-btn pond-label"
            title="池位連結與 QR Code"
            aria-label="池位連結與 QR Code"
            onClick={() => show(true)}
          >
            <QrCode size={16} />
          </Button>
          {p.openedAt && <span>第 {dayCount(p.openedAt, board.now) + 1} 天</span>}
        </div>
        {p.attention && (
          <button
            type="button"
            className="watch-pond"
            onClick={() => jump.records({ site, pond: p.code, kind: "journal" })}
          >
            <Activity size={14} />
            異常待追蹤
            <ChevronRight size={14} />
          </button>
        )}
        {open && <Occupants />}
      </div>
      {open && !rounds && <QuickActions />}
      {open ? (
        <div className="pond-insights" key={site + p.code}>
          <section className="water-snapshot">
            <div className="split">
              <h3>最近水質</h3>
              <time>{p.waterAt ? formatTime(p.waterAt) : "尚未量測"}</time>
            </div>
            <div className="readings">
              {water.map((v) => (
                <div key={v.name}>
                  <span>
                    {v.name} <small>{v.unit}</small>
                  </span>
                  <strong className={v.value.length > 5 ? "range" : undefined}>{v.value}</strong>
                  {mixedTimes && <small>{v.at ? formatTime(v.at) : "未量測"}</small>}
                </div>
              ))}
            </div>
            <div className="water-foot">
              {p.water?.color && <p className="last-color">水色 · {p.water.color}</p>}
              {rounds && allowed && (
                <button type="button" onClick={() => edit({ pond: p, kind: "water" })}>
                  <Droplets size={14} />
                  測水質
                </button>
              )}
            </div>
          </section>
          {data ? (
            <Measurements data={data} />
          ) : error ? (
            <Problem error={error} retry={() => void refetch()} />
          ) : (
            <div className="mini-plot" aria-label="讀取量測" />
          )}
          <section className="brief-feed">
            <div>
              <h3>今日投餵</h3>
              <p>
                {p.todayFeeds === 0
                  ? "尚無登記"
                  : site === "annan"
                    ? p.todayFeeds + " 餐有紀錄"
                    : "日總量已登記"}
              </p>
            </div>
            <strong>
              {p.hasWeight
                ? fmt(p.todayGrams) + " g" + (p.otherUnits ? " ＋ 其他" : "")
                : p.otherUnits
                  ? "非重量單位"
                  : "—"}
            </strong>
          </section>
        </div>
      ) : (
        <div className="idle-pond stack">
          <p>
            {!allowed
              ? "目前沒有在養批次。"
              : p.status === "empty"
                ? "可登記新批次，或從其他池缸移入。"
                : "啟用後即可重新登記放養。"}
          </p>
          {allowed && (
            <Button
              variant="primary"
              onClick={() => edit({ pond: p, kind: p.status === "empty" ? "stock" : "lifecycle" })}
            >
              <Plus size={15} />
              {p.status === "empty" ? "登記放養" : "啟用池位"}
            </Button>
          )}
          {!!data?.cycles.length && (
            <button
              className="inline-link"
              type="button"
              onClick={() => jump.report(p, data.cycles[0]?.id)}
            >
              查看最近封存池期
              <ArrowUpRight size={14} />
            </button>
          )}
        </div>
      )}
      <div className="panel-actions">
        {allowed && !rounds && (
          <Button size="sm" onClick={() => edit({ pond: p })}>
            {open ? "其他作業" : "管理池位"}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => jump.report(p)}>
          池期報表
          <ArrowUpRight size={14} />
        </Button>
      </div>
      {!!data?.recent.length && (
        <div className="recent-pond">
          <div className="split">
            <h3>最近作業</h3>
            <button type="button" onClick={() => jump.records({ site, pond: p.code })}>
              全部
              <ChevronRight size={14} />
            </button>
          </div>
          {data.recent.slice(0, 3).map((e) => (
            <EventLine key={e.id} event={e} compact />
          ))}
        </div>
      )}
      {rounds && allowed && (
        <div className="field-commands">
          <Button className="entry-action" variant="primary" onClick={() => edit({ pond: p })}>
            <Plus size={17} />
            {open ? "新增紀錄" : "管理池位"}
          </Button>
          <Button className="rounds-action" onClick={rounds}>
            <ClipboardCheck size={16} />
            批次巡池
          </Button>
        </div>
      )}
    </aside>
  );
}
