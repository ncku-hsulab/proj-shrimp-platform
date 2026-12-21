import { CycleStartButton } from "@/components/CycleStartButton";

import { ArchiveSummary } from "./ArchiveSummary";
import { Occupants, StaySummary } from "./Occupants";
import { type RefObject, lazy, Suspense, useId, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  ChevronRight,
  ChevronDown,
  Plus,
  Activity,
  QrCode,
  ClipboardCheck,
  Droplets,
} from "lucide-react";
import { Button, Dialog, AutoHeight } from "@ui";
import { useApp } from "@/app/context";
import { latestReadings } from "@/lib/water";
import { useJump } from "@/hooks/useJump";
import { balance, fmt, kinds, writable } from "@/lib/farm";
import { dayCount, formatTime } from "@/lib/time";
import { Status } from "@/components/FarmControls";
import { Problem } from "@/components/States";
import { EventLine } from "@/features/ledger/EventLine";
import { Measurements } from "./Measurements";

const PondLabel = lazy(() => import("./PondLabel"));

function PondCode() {
  const [open, show] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="icon-btn pond-label"
        title="池位連結與 QR Code"
        aria-label="池位連結與 QR Code"
        onClick={() => show(true)}
      >
        <QrCode size={18} />
      </Button>
      <Suspense fallback={null}>{open && <PondLabel close={() => show(false)} />}</Suspense>
    </>
  );
}

function DetailsRow({
  name,
  value,
  children,
}: {
  name: string;
  value: ReactNode;
  children: ReactNode;
}) {
  const [expanded, toggle] = useState(false);
  const id = useId();
  return (
    <section className="pond-disclosure">
      <button
        type="button"
        className="detail-toggle"
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => toggle((v) => !v)}
      >
        <span>{name}</span>
        <span>{value}</span>
        <ChevronDown size={16} />
      </button>
      <div id={id}>
        <AutoHeight>{expanded && <div className="detail-content">{children}</div>}</AutoHeight>
      </div>
    </section>
  );
}

export function PondCommands({ rounds }: { rounds?: () => void }) {
  const { selected: pond, edit } = useApp();
  const open = !!pond.cycleId;
  return (
    <>
      {open && !rounds && (
        <Button onClick={() => edit({ pond, kind: "water" })}>
          <Droplets size={16} />
          測水質
        </Button>
      )}
      <Button className="entry-action" variant="primary" onClick={() => edit({ pond })}>
        <Plus size={17} />
        {open ? "新增紀錄" : "管理池位"}
      </Button>
      {rounds && (
        <Button className="rounds-action" onClick={rounds}>
          <ClipboardCheck size={16} />
          批次巡池
        </Button>
      )}
    </>
  );
}

function useLocationText() {
  const { board, selected: p } = useApp();
  return p.openedAt
    ? p.zone + " · 池期第 " + (dayCount(p.openedAt, board.now) + 1) + " 天"
    : p.zone;
}

export function PondSheet({
  preview = false,
  source,
  open,
  onOpenChange,
}: {
  open: boolean;
  preview?: boolean;
  source: RefObject<HTMLDivElement | null>;
  onOpenChange: (next: boolean) => void;
}) {
  const { area, selected: p, user, site } = useApp();
  const location = useLocationText();
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={p.code + " 池況"}
      origin={{ source, label: p.code }}
      description={location}
      headerAction={<PondCode />}
      footer={!preview && area === "work" && writable(user, site) ? <PondCommands /> : undefined}
    >
      <PondPanel layout="sheet" preview={preview} />
    </Dialog>
  );
}

export function PondPanel({
  layout,
  preview = false,
}: {
  preview?: boolean;
  layout: "sheet" | "inspector";
}) {
  const { selected: p, site, area, user, edit, queries } = useApp();
  const jump = useJump();
  const location = useLocationText();
  const { data, error, refetch } = useQuery(queries.pond(site, p.code));
  const open = p.status === "active" || p.status === "holding";
  const pending = p.pendingInventory;
  const allowed = !preview && area === "work" && writable(user, site);
  const sheet = layout === "sheet";
  const water = latestReadings(
    data?.water ?? (p.water && p.waterAt ? [{ data: p.water, at: p.waterAt }] : []),
  );
  const mixedTimes = water.some((v) => v.at && v.at !== p.waterAt);
  const lastTime = p.waterAt ? formatTime(p.waterAt) : "尚未量測";
  const waterDetail = (
    <section className="water-snapshot">
      {!sheet && (
        <div className="split">
          <h3>最近水質</h3>
          <time dateTime={p.waterAt}>{lastTime}</time>
        </div>
      )}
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
      {(p.water?.color || (!sheet && allowed)) && (
        <div className="water-foot">
          {p.water?.color &&
            (sheet ? (
              <time dateTime={p.waterAt}>量測於 {lastTime}</time>
            ) : (
              <p className="last-color">水色 · {p.water.color}</p>
            ))}
          {!sheet && allowed && (
            <button type="button" onClick={() => edit({ pond: p, kind: "water" })}>
              <Droplets size={15} />
              測水質
            </button>
          )}
        </div>
      )}
    </section>
  );
  return (
    <aside className="pond-panel" aria-label="池缸詳情" key={site + p.code}>
      {!sheet && (
        <div className="inspector-id">
          <div>
            <h2 aria-live="polite">{p.code}</h2>
            <span>{location}</span>
          </div>
          <PondCode />
        </div>
      )}
      {p.attention && (
        <button
          type="button"
          className="watch-pond"
          onClick={() => jump.records({ site, pond: p.code, kind: "journal" })}
        >
          <Activity size={15} />
          異常待追蹤
          <ChevronRight size={15} />
        </button>
      )}
      {open ? (
        <>
          <StaySummary />
          <DetailsRow
            name="在池批次"
            value={
              <>
                <Status pond={p} /> {fmt(balance(p))} 尾
              </>
            }
          >
            <Occupants />
          </DetailsRow>
          {data ? (
            <Measurements data={data} sheet={sheet} />
          ) : error ? (
            <Problem error={error} retry={() => void refetch()} />
          ) : (
            <div className="mini-plot" aria-label="讀取量測" />
          )}
          {sheet ? (
            <DetailsRow
              name="最近水質"
              value={p.water?.color ? "水色 · " + p.water.color : lastTime}
            >
              {waterDetail}
            </DetailsRow>
          ) : (
            waterDetail
          )}
          <section className="brief-feed">
            <h3>今日投餵</h3>
            <span>
              {p.todayFeeds === 0 ? "尚無登記" : site === "annan" ? p.todayFeeds + " 餐" : "日總量"}
            </span>
            {p.todayFeeds > 0 && (
              <strong>
                {p.hasWeight
                  ? fmt(p.todayGrams) + " g" + (p.otherUnits ? " ＋ 其他" : "")
                  : p.otherUnits
                    ? "非重量單位"
                    : "—"}
              </strong>
            )}
          </section>
        </>
      ) : (
        <div className="idle-pond stack">
          <div>{pending ? <span className="chip">盤點待核</span> : <Status pond={p} />}</div>
          <p>
            {pending
              ? "歷史原表無法確認目前存量。核對批次與尾數後，登記首次入池即可開期。"
              : !allowed
                ? "目前沒有在養批次。"
                : p.status === "empty"
                  ? "可登記新批次，或從其他池缸移入。"
                  : "啟用後即可重新登記放養。"}
          </p>
          {pending && !preview && <CycleStartButton code={p.code} />}
          {allowed && !pending && (
            <Button
              variant="primary"
              onClick={() => edit({ pond: p, kind: p.status === "empty" ? "stock" : "lifecycle" })}
            >
              <Plus size={15} />
              {p.status === "empty" ? "登記放養" : "啟用池位"}
            </Button>
          )}
          {(!pending || !!data?.cycles.length) && (
            <button
              className="inline-link"
              type="button"
              onClick={() => jump.report(p, data?.cycles[0]?.id)}
            >
              {data?.cycles.length ? "查看最近封存池期" : "池期報表"}
              <ArrowUpRight size={14} />
            </button>
          )}
        </div>
      )}
      {pending ? (
        <ArchiveSummary pond={p} />
      ) : (
        user.archive && (
          <button type="button" className="inline-link" onClick={() => jump.archive(p)}>
            {p.code} 歷史資料 <ArrowUpRight size={14} />
          </button>
        )
      )}
      {!!data?.recent.length && (
        <DetailsRow name="最近作業" value={kinds[data.recent[0].kind]}>
          {data.recent.slice(0, 3).map((e) => (
            <EventLine key={e.id} event={e} compact />
          ))}
          <button
            type="button"
            className="all-activity"
            onClick={() => jump.records({ site, pond: p.code })}
          >
            全部作業紀錄 <ArrowUpRight size={14} />
          </button>
        </DetailsRow>
      )}
    </aside>
  );
}
