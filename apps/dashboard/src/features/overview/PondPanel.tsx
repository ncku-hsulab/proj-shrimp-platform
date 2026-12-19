import { lazy, Suspense, useState } from "react";
import { growthSeries } from "@/lib/growth";
import { QrCode } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import {
  ArrowUpRight,
  ChevronRight,
  Droplets,
  Scale,
  Utensils,
  Plus,
  NotebookPen,
  MoveRight,
  ArrowLeftRight,
  Activity,
} from "lucide-react";
import { Button, Trend } from "@ui";
import { useApp, type EditorKind } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { useJump } from "@/hooks/useJump";
import { balance, fmt, getBatch, sexNames, writable } from "@/lib/farm";
import { dayCount, formatTime } from "@/lib/time";
import { Status, Segments } from "@/components/FarmControls";
import { Problem, Empty } from "@/components/States";
import { EventLine } from "@/features/ledger/EventLine";

const PondLabel = lazy(() => import("./PondLabel"));
const shortcuts = [
  ["water", "測水質", Droplets],
  ["feed", "投餵", Utensils],
  ["sample", "秤重", Scale],
  ["journal", "寫池誌", NotebookPen],
] as const;
const chartChoices = [
  { label: "均重", value: "weight" },
  { label: "水溫", value: "temp" },
  { label: "溶氧", value: "oxygen" },
] as const;
type Chart = (typeof chartChoices)[number]["value"];

export function PondPanel() {
  const { board, selected: p, site, user, edit, queries } = useApp();
  const jump = useJump();
  const [label, show] = useState(false);
  const { data, error, refetch } = useQuery(queries.pond(site, p.code));
  const [chart, setChart] = useWorkspaceState<Chart>("overviewChart", "weight");
  const allowed = writable(user, site);
  const active = p.status === "active",
    open = active || p.status === "holding";
  const action = (kind?: EditorKind) => edit({ pond: p, kind });
  const metric = data?.metrics;
  const readings =
    chart === "weight"
      ? metric?.growth
          .filter((g) => g.weightG !== undefined)
          .map((g) => ({ date: g.date, value: g.weightG ?? null }))
      : data?.water.map((w) => ({
          date: w.at,
          value: (chart === "temp" ? w.data.temperature : w.data.oxygen) ?? null,
        }));
  const unit = chart === "weight" ? "g／尾" : chart === "temp" ? "°C" : "mg/L";
  const recent = readings?.findLast((v) => v.value !== null);
  const latestName = chartChoices.find((x) => x.value === chart)?.label;
  return (
    <aside className="panel pond-panel" aria-label="池缸詳情">
      <Suspense fallback={null}>{label && <PondLabel close={() => show(false)} />}</Suspense>
      <div className="pond-id">
        <div className="split">
          <span className="zone-name">{p.zone}</span>
          <Status pond={p} />
        </div>
        <div className="split">
          <div className="row">
            <h2 aria-live="polite">{p.code}</h2>
            <Button
              variant="ghost"
              aria-label="池位連結與 QR Code"
              title="池位連結與 QR Code"
              className="icon-btn pond-label"
              size="sm"
              onClick={() => show(true)}
            >
              <QrCode size={17} />
            </Button>
          </div>
          {p.openedAt && (
            <span className="fine">
              開養第 <b className="tabular">{dayCount(p.openedAt, board.now) + 1}</b> 天
            </span>
          )}
        </div>
        {p.attention && (
          <button
            className="warning row"
            type="button"
            onClick={() => jump.records({ site, pond: p.code, kind: "journal" })}
          >
            <Activity size={15} />
            異常待追蹤
            <ChevronRight size={15} />
          </button>
        )}
        {open && (
          <>
            <div className="holdings">
              {p.holdings.map((h) => (
                <div className="split" key={h.batchId + h.sex}>
                  <button
                    className="inline-link"
                    onClick={() => jump.batch(h.batchId)}
                    type="button"
                  >
                    {getBatch(board, h.batchId)?.name}
                    <ArrowUpRight size={14} />
                  </button>
                  <span>
                    {h.sex !== "mixed" && sexNames[h.sex] + " · "}
                    {fmt(h.count)} 尾
                  </span>
                </div>
              ))}
              {p.tagged > 0 && (
                <div className="split">
                  <button type="button" className="inline-link" onClick={() => jump.tag(p.code)}>
                    已標記個體 <ArrowUpRight size={14} />
                  </button>
                  <span>{p.tagged} 尾</span>
                </div>
              )}
              {balance(p) === 0 && <div className="fine">帳面尾數已歸零，核對後可清池。</div>}
            </div>
            {allowed && (
              <div className="shortcuts">
                {shortcuts
                  .filter(([kind]) => active || kind === "water")
                  .map(([kind, name, Icon]) => (
                    <button type="button" key={kind} onClick={() => action(kind)}>
                      <Icon size={19} />
                      {name}
                    </button>
                  ))}
                {!active && (
                  <button type="button" onClick={() => action("lifecycle")}>
                    <ArrowLeftRight size={19} />
                    池況管理
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
      {open ? (
        <>
          <div className="pond-section">
            <div className="split">
              <h3>最近水質</h3>
              <span className="fine">{p.waterAt ? formatTime(p.waterAt) : "尚未量測"}</span>
            </div>
            <div className="readings">
              <div>
                <span>
                  水溫 <small>°C</small>
                </span>
                <strong>{fmt(p.water?.temperature)}</strong>
              </div>
              <div>
                <span>
                  溶氧 <small>mg/L</small>
                </span>
                <strong>{fmt(p.water?.oxygen)}</strong>
              </div>
              <div>
                <span>
                  酸鹼值 <small>pH</small>
                </span>
                <strong>
                  {p.water?.phMin !== undefined && p.water?.phMax !== undefined
                    ? p.water.phMin + "–" + p.water.phMax
                    : fmt(p.water?.ph)}
                </strong>
              </div>
            </div>
          </div>
          <div className="pond-section trend-section">
            <div className="split">
              <h3>池況趨勢</h3>
              <Segments name="趨勢項目" value={chart} items={chartChoices} choose={setChart} />
            </div>
            {data ? (
              <motion.div
                initial={{ y: 3 }}
                animate={{ y: 0 }}
                transition={{ duration: 0.13 }}
                key={p.code + chart}
              >
                {recent ? (
                  <>
                    <div className="trend-value">
                      <strong>{fmt(recent.value ?? undefined)}</strong> {unit}{" "}
                      {chart === "weight" && metric?.latestAdg !== undefined && (
                        <span>日增重 {fmt(metric.latestAdg, 3)} g</span>
                      )}
                    </div>
                    <Trend
                      height={139}
                      unit={unit}
                      label={p.code + " " + latestName + "變化"}
                      series={
                        chart === "weight" && metric
                          ? growthSeries(board, metric.growth)
                          : [{ name: latestName ?? "", points: readings ?? [] }]
                      }
                    />
                  </>
                ) : (
                  <Empty title={`本期尚無${latestName}紀錄`} />
                )}
              </motion.div>
            ) : error ? (
              <Problem error={error} retry={() => void refetch()} />
            ) : (
              <div className="trend-pending" />
            )}
          </div>
          <div className="pond-section brief-feed">
            <div className="split">
              <div>
                <h3>今日投餵</h3>
                <p className="fine">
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
            </div>
          </div>
        </>
      ) : (
        <div className="pond-section stack">
          <p className="muted">
            {!allowed
              ? "目前沒有在養批次。"
              : p.status === "empty"
                ? "可登記新批次，或從其他池缸移入。"
                : "啟用後即可重新登記放養。"}
          </p>
          {allowed && (
            <Button
              variant="primary"
              onClick={() => action(p.status === "empty" ? "stock" : "lifecycle")}
            >
              <Plus size={15} />
              {p.status === "empty" ? "登記放養" : "啟用池位"}
            </Button>
          )}
          {data?.cycles.length ? (
            <button
              type="button"
              className="inline-link"
              onClick={() => jump.report(p, data.cycles[0]?.id)}
            >
              查看最近封存池期
              <MoveRight size={15} />
            </button>
          ) : null}
        </div>
      )}
      <div className="panel-actions">
        {allowed && <Button onClick={() => action()}>{open ? "其他作業" : "管理池位"}</Button>}
        <Button variant="ghost" onClick={() => jump.report(p)}>
          池期報表
          <ArrowUpRight size={15} />
        </Button>
      </div>
      {data?.recent.length ? (
        <div className="pond-section recent-pond">
          <div className="split">
            <h3>最近作業</h3>
            <button
              type="button"
              onClick={() => jump.records({ site, pond: p.code })}
              className="inline-link"
            >
              全部
              <ChevronRight size={14} />
            </button>
          </div>
          {data.recent.slice(0, 3).map((e) => (
            <EventLine key={e.id} event={e} compact />
          ))}
        </div>
      ) : null}
    </aside>
  );
}
