import { RangeTrend } from "@/components/RangeTrend";
import { PondCode } from "@/components/PondCode";
import { useMemo, useState } from "react";
import {
  ArrowLeftRight,
  ArrowUpRight,
  ChevronDown,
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
import { PaperShortcut } from "./PaperShortcut";
import { AutoHeight, Disclosure, Button, Segments } from "@ui";
import type { BroodSpawn } from "@/api/types";
import { formatTime } from "@/lib/time";
import { useWorkspaceState } from "@/app/state";
import { Family, Reference } from "./Family";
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
        <PondCode site="annan" code={spawn.pond} /> · {formatTime(spawn.spawnedAt)} 產卵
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
                variant={!profile.visit && profile.pending[0] === s ? "primary" : "secondary"}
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
            <Disclosure className="brood-extra" label="暫置與交班" summary={s.temporaryLocation}>
              {s.temporaryLocation && <p>暫置位置　{s.temporaryLocation}</p>}
              {s.nurseryPrep && <p>備缸情形　{s.nurseryPrep}</p>}
              {s.handover && <p>交班事項　{s.handover}</p>}
            </Disclosure>
          )}
        </div>
      ))}
    </section>
  );
}

function Ledger({ profile }: { profile: Profile }) {
  const [shown, setShown] = useState(8);
  const entries = useMemo(() => history(profile), [profile]);
  return (
    <section className="brood-ledger" aria-label="個體歷程">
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
                {item.detail &&
                  (item.detail.length > 86 ? (
                    <Disclosure label="展開紀錄">
                      <p>{item.detail}</p>
                    </Disclosure>
                  ) : (
                    <p>{item.detail}</p>
                  ))}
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
  );
}

function Weights({ profile }: { profile: Profile }) {
  const [shown, setShown] = useState(10);
  const weights = useMemo(
    () =>
      profile.observations.flatMap((r) =>
        r.weightG === undefined ? [] : [{ id: r.id, date: r.at, value: r.weightG, note: r.pond }],
      ),
    [profile],
  );
  if (!weights.length) return <p className="brood-quiet">尚未登記個體體重。</p>;
  return (
    <section className="brood-growth" aria-label="個體秤重">
      {weights.length >= 2 && (
        <RangeTrend
          label={profile.animal.tag + " 個體秤重"}
          height={194}
          unit="g"
          decimals={2}
          series={[{ name: "體重", points: weights }]}
        />
      )}
      <ol>
        {weights.slice(0, shown).map((w) => (
          <li key={w.id}>
            <time dateTime={w.date}>
              {w.date.slice(0, 4)}/{formatTime(w.date)}
            </time>
            <span>{w.note}</span>
            <strong>{formatted(w.value)} g</strong>
          </li>
        ))}
      </ol>
      {weights.length > shown && (
        <button className="brood-link" type="button" onClick={() => setShown((n) => n + 10)}>
          較早秤重（還有 {weights.length - shown} 筆）
        </button>
      )}
    </section>
  );
}

const pages = { ledger: "個體歷程", family: "配對與子代", growth: "體重變化" };
function IndividualHistory({ profile }: { profile: Profile }) {
  const [view, switchTo] = useWorkspaceState<keyof typeof pages>(
    "brood:view:" + profile.animal.id,
    "ledger",
  );
  return (
    <div className="brood-history">
      <div className="brood-views">
        <Segments
          name="個體資料"
          indicator="capsule"
          value={view}
          choose={switchTo}
          items={(Object.keys(pages) as (keyof typeof pages)[]).map((key) => ({
            value: key,
            label: (
              <>
                {pages[key]}
                {key === "family" && !!profile.spawns.length && (
                  <span aria-hidden="true">{profile.spawns.length}</span>
                )}
              </>
            ),
          }))}
        />
      </div>
      {view === "ledger" ? (
        <Ledger profile={profile} />
      ) : view === "family" ? (
        <Family profile={profile} />
      ) : (
        <Weights profile={profile} />
      )}
    </div>
  );
}

export function Individual({ profile, open }: Props) {
  const [more, toggle] = useState(false);
  const { animal: a, batch, visit } = profile;
  const female = a.sex === "F";
  const Sex = female ? Venus : Mars;
  const operations = individualActions(profile);
  const controls = open
    ? operations.map((action, index) => {
        const Icon = icons[action];
        return (
          <Button
            key={action}
            size="sm"
            variant={
              action === "retire"
                ? "ghost"
                : index === 0 && (visit || !profile.pending.length)
                  ? "primary"
                  : "secondary"
            }
            onClick={() => open(action)}
          >
            <Icon size={16} aria-hidden="true" />
            {action === "return" && !visit?.spawnId ? "未產回缸" : labels[action]}
          </Button>
        );
      })
    : [];
  const status = pendingLabel(profile);
  const stageRecord = profile.observations.find(
    (r) => r.ovaryStage !== undefined || r.stageNotMeasured,
  );
  return (
    <div className="brood-detail">
      <section className="brood-summary" data-more={more}>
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
            <strong>
              <Reference to={a.retiredAt ? undefined : { pond: a.pond }}>
                <PondCode site="annan" code={a.pond} />
              </Reference>
            </strong>
          </div>
        </div>
        <p className="brood-lineage">
          <span>來源批次</span>
          <Reference to={batch?.id ? { batch: batch.id } : undefined}>
            {batch?.name || "未記錄"}
          </Reference>
          {batch?.family && " · " + batch.family}
          {batch?.generation && " · " + batch.generation}
          <span>上眼標 {a.taggedAt.slice(0, 10)}</span>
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
            原催熟缸 <PondCode site="annan" code={visit.from} /> → 產卵桶{" "}
            <PondCode site="annan" code={visit.pond} /> · {formatTime(visit.departedAt)} 移出
          </p>
        )}
        {!visit && <FollowUp profile={profile} open={open} />}
        {open && !!operations.length && (
          <>
            <div className="brood-help">
              <span>
                {visit
                  ? visit.spawnId
                    ? "已記產卵，確認母蝦是否回原缸"
                    : "有產卵先登記，未產可直接回缸"
                  : operations.includes("visit")
                    ? "日常記錄體重與分期。移往產卵桶請選「移出待產」。"
                    : "記錄體重或變更所在缸"}
              </span>
              <PaperShortcut />
            </div>
            <AutoHeight className="brood-action-height">
              <div className="brood-actions">
                {controls[0]}
                <button
                  type="button"
                  className="brood-more"
                  aria-expanded={more}
                  onClick={() => toggle((value) => !value)}
                >
                  {more ? "收起作業" : "更多作業"}
                  <ChevronDown size={15} aria-hidden="true" />
                </button>
                {controls.slice(1)}
              </div>
            </AutoHeight>
          </>
        )}

        {visit && <FollowUp profile={profile} open={open} />}
      </section>
      <IndividualHistory profile={profile} />
    </div>
  );
}
