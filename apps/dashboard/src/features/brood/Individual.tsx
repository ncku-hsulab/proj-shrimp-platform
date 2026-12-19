import { useMemo, useState } from "react";
import {
  ArrowLeftRight,
  ArrowUpRight,
  CircleStop,
  ClipboardPen,
  CornerDownLeft,
  Egg,
  Mars,
  Scale,
  Tag,
  Venus,
  Waves,
  type LucideIcon,
} from "lucide-react";
import { Button, Trend } from "@ui";
import type { BroodSpawn } from "@/api/types";
import { formatTime } from "@/lib/time";
import {
  formatted,
  history,
  individualActions,
  labels,
  latestEggs,
  pendingLabel,
  type Action,
  type Profile,
} from "./records";

const icons: Record<Action, LucideIcon> = {
  tag: Tag,
  move: ArrowLeftRight,
  observe: Scale,
  visit: ArrowUpRight,
  spawn: Egg,
  recordEggs: ClipboardPen,
  return: CornerDownLeft,
  hatch: Egg,
  end: CircleStop,
  distribute: Waves,
  retire: CircleStop,
};

type Props = { profile: Profile; open?: (action: Action, spawn?: BroodSpawn) => void };

function SpawnStatus({ spawn }: { spawn: BroodSpawn }) {
  const { eggs, fertilityPct } = latestEggs(spawn);
  return (
    <div>
      <strong>{spawn.status === "spawned" ? "待確認孵化" : "待分苗"}</strong>
      <span>
        {spawn.pond} · {formatTime(spawn.spawnedAt)} 產卵
      </span>
      {eggs !== undefined && <span>{formatted(eggs)} 顆卵</span>}
      {fertilityPct !== undefined && <span>受精率 {formatted(fertilityPct)}%</span>}
      {spawn.n2 !== undefined && <span>N2 {formatted(spawn.n2)} 尾</span>}
    </div>
  );
}

function FollowUp({ profile, open }: Props) {
  if (!profile.pending.length) return null;
  return (
    <section className="brood-followup" aria-label="產卵後續">
      {profile.pending.map((s) => (
        <div className="brood-next" key={s.id}>
          <SpawnStatus spawn={s} />
          {open && (
            <div className="brood-actions">
              <Button
                size="sm"
                onClick={() => open(s.status === "spawned" ? "hatch" : "distribute", s)}
              >
                {s.status === "spawned" ? labels.hatch : labels.distribute}
              </Button>
              <Button size="sm" onClick={() => open("recordEggs", s)}>
                {labels.recordEggs}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => open("end", s)}>
                {labels.end}
              </Button>
            </div>
          )}
          {(s.temporaryLocation || s.nurseryPrep || s.handover) && (
            <details className="brood-extra">
              <summary>暫置與交班{s.temporaryLocation && " · " + s.temporaryLocation}</summary>
              {s.temporaryLocation && <p>暫置位置　{s.temporaryLocation}</p>}
              {s.nurseryPrep && <p>備缸情形　{s.nurseryPrep}</p>}
              {s.handover && <p>交班事項　{s.handover}</p>}
            </details>
          )}
        </div>
      ))}
    </section>
  );
}

function IndividualHistory({ profile }: { profile: Profile }) {
  const [shown, setShown] = useState(6);
  const [trend, setTrend] = useState(false);
  const entries = useMemo(() => history(profile), [profile]);
  const weights = useMemo(
    () =>
      profile.observations.flatMap((r) =>
        r.weightG === undefined ? [] : [{ date: r.at, value: r.weightG, note: r.pond }],
      ),
    [profile],
  );
  const hasTrend = weights.length >= 2;
  return (
    <div
      className="brood-card brood-history"
      data-chart={hasTrend ? (trend ? "active" : "available") : "none"}
    >
      <section className="brood-ledger">
        <div className="brood-sectionbar">
          <h3>個體歷程</h3>
          {hasTrend && (
            <Button size="sm" variant="ghost" onClick={() => setTrend(true)}>
              體重變化
            </Button>
          )}
        </div>
        <ol className="brood-timeline">
          {entries.slice(0, shown).map((item) => {
            const Icon = icons[item.action];
            return (
              <li key={item.id}>
                <time dateTime={item.at}>
                  {item.at.slice(0, 4)}/{formatTime(item.at)}
                </time>
                <span className="brood-event">
                  <Icon size={15} aria-hidden="true" />
                </span>
                <div>
                  <h4>{item.title}</h4>
                  {item.detail && <p>{item.detail}</p>}
                </div>
              </li>
            );
          })}
        </ol>
        {entries.length > shown && (
          <Button size="sm" variant="ghost" onClick={() => setShown((v) => v + 10)}>
            顯示較早紀錄（還有 {entries.length - shown} 筆）
          </Button>
        )}
        {!entries.length && <p className="brood-quiet">尚無歷程</p>}
      </section>
      {hasTrend && (
        <section className="brood-growth">
          <div className="brood-sectionbar">
            <h3>體重變化</h3>
            <Button size="sm" variant="ghost" onClick={() => setTrend(false)}>
              查看歷程
            </Button>
          </div>
          <Trend
            label={profile.animal.tag + " 個體秤重"}
            height={194}
            unit="g"
            decimals={2}
            series={[{ name: "體重", points: weights }]}
          />
        </section>
      )}
    </div>
  );
}

export function Individual({ profile, open }: Props) {
  const { animal: a, batch, visit } = profile;
  const female = a.sex === "F";
  const Sex = female ? Venus : Mars;
  const operations = individualActions(profile);
  const status = pendingLabel(profile);
  const stageRecord = profile.observations.find(
    (r) => r.ovaryStage !== undefined || r.stageNotMeasured,
  );
  return (
    <div className="brood-detail">
      <section className="brood-card brood-summary">
        <div className="brood-sectionbar">
          <div className="brood-tag">
            <h2>{a.tag}</h2>
            <span>
              <Sex size={16} aria-hidden="true" />
              {female ? "母蝦" : "公蝦"}
            </span>
            {!!status && <span className="brood-status">{status}</span>}
          </div>
          <div className="brood-location">
            <span>{a.retiredAt ? "離場前" : "目前位置"}</span>
            <strong>{a.pond}</strong>
          </div>
        </div>
        <p className="brood-lineage">
          <span>來源批次</span>
          {[batch?.name, batch?.family, batch?.generation].filter(Boolean).join(" · ") || "未記錄"}
        </p>
        <dl className="brood-metrics">
          <div>
            <dt>最近體重</dt>
            <dd>
              {a.weightG === undefined ? (
                "—"
              ) : (
                <>
                  {formatted(a.weightG)}
                  <small> g</small>
                </>
              )}
            </dd>
          </div>
          {female ? (
            <>
              <div>
                <dt>{stageRecord?.stageNotMeasured ? "上次實測階段" : "卵巢階段"}</dt>
                <dd>{a.ovaryStage === undefined ? "—" : formatted(a.ovaryStage)}</dd>
              </div>
              <div>
                <dt>產卵紀錄</dt>
                <dd>
                  {formatted(profile.spawns.length)}
                  <small> 次</small>
                </dd>
              </div>
            </>
          ) : (
            <>
              <div>
                <dt>觀測紀錄</dt>
                <dd>
                  {formatted(profile.observations.length)}
                  <small> 筆</small>
                </dd>
              </div>
              <div>
                <dt>移缸紀錄</dt>
                <dd>
                  {formatted(profile.movements.filter((m) => m.from).length)}
                  <small> 次</small>
                </dd>
              </div>
            </>
          )}
        </dl>
        {female && stageRecord?.stageNotMeasured && (
          <p className="brood-route">
            {formatTime(stageRecord.at)} 卵巢階段未測 · {stageRecord.stageNotMeasured}
          </p>
        )}
        {a.retiredAt && (
          <p className="brood-notice">
            已於 {a.retiredAt.slice(0, 10)} 離場 · {a.reason}
          </p>
        )}
        {visit && (
          <p className="brood-route">
            原催熟缸 {visit.from} → 產卵桶 {visit.pond} · {formatTime(visit.departedAt)} 移出
          </p>
        )}
        {open && !!operations.length && (
          <div className="brood-actions">
            {operations.map((action, index) => {
              const Icon = icons[action];
              return (
                <Button
                  key={action}
                  variant={action === "retire" ? "ghost" : index === 0 ? "primary" : "secondary"}
                  onClick={() => open(action)}
                >
                  <Icon size={16} aria-hidden="true" />
                  {action === "return" && !visit?.spawnId ? "未產回缸" : labels[action]}
                </Button>
              );
            })}
          </div>
        )}
        <FollowUp profile={profile} open={open} />
      </section>
      <IndividualHistory profile={profile} />
    </div>
  );
}
