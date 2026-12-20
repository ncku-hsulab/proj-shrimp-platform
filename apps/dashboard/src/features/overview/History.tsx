import { useState, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Box,
  LayoutGrid,
} from "lucide-react";
import { Button, Dialog, Field, Segments } from "@ui";
import { TimeSheet } from "@/components/TimeField";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { useCompact } from "@/hooks/useCompact";
import { dayCount, localSecond, defaultSnapshot, timestamp, today } from "@/lib/time";
import { latestReadings } from "@/lib/water";
import { statusNames } from "@/lib/farm";
import { HandheldTitle } from "@/app/HandheldTitle";
import { SitePicker } from "@/components/FarmControls";
import { Problem } from "@/components/States";
import { AtTime } from "./AtTime";
import { MapFrame } from "./MapFrame";
import { PondStrip } from "./PondPeek";
import { TimeTrack, type WindowDays } from "./Ruler";
import "./overview.css";
import "./history.css";

const display = [
  {
    value: "map",
    label: (
      <>
        <Box size={16} />
        立體
      </>
    ),
  },
  {
    value: "flat",
    label: (
      <>
        <LayoutGrid size={15} />
        平面
      </>
    ),
  },
] as const;
const day = 86400_000;

export function History() {
  const navigate = useNavigate();
  const { site, select, selected, queries } = useApp();
  const [time, change] = useWorkspaceState("snapshotTime", defaultSnapshot);
  const [view, setView] = useWorkspaceState<"map" | "flat" | "list">("overviewView", "map");
  const relief = view !== "flat";
  const summary = useRef<HTMLDivElement>(null);
  const [detail, show] = useState(false);
  const [precise, edit] = useState<"native" | "reel" | null>(null);
  const [end, setEnd] = useState(() =>
    Math.max(Math.floor(Date.now() / 1000) * 1000, Date.parse(timestamp(time))),
  );
  const [range, setRange] = useState<WindowDays>(() =>
    dayCount(time) > 30 ? 180 : dayCount(time) > 7 ? 30 : 7,
  );
  const at = Date.parse(timestamp(time));
  const [until, setUntil] = useState(() => (at < end - range * day ? at + (range * day) / 2 : end));
  function windowFor(next: number, width: WindowDays) {
    const latest = Math.max(end, Math.floor(Date.now() / 1000) * 1000);
    setEnd(latest);
    setUntil(next < latest - width * day ? next + (width * day) / 2 : latest);
  }
  const compact = useCompact();
  const query = useQuery({
    ...queries.history(site, timestamp(time)),
    placeholderData: (previous) => (previous?.site === site ? previous : undefined),
  });
  const snapshot = query.data;
  const prior = snapshot?.ponds.find((p) => p.code === selected.code);
  function focus(value: Date) {
    if (!Number.isFinite(value.getTime())) return;
    const next = localSecond(new Date(Math.min(Date.now(), value.getTime())));
    if (next < "1900-01-01") return;
    const ms = Date.parse(timestamp(next));
    if (ms < until - range * day || ms > until) windowFor(ms, range);
    change(next);
  }
  function choose(code: string) {
    if (compact && code === selected.code) show(true);
    select(site, code);
  }
  const days = Math.max(0, dayCount(time));
  const shown = (snapshot?.at ?? time).slice(0, 19).replace("T", " ");
  const info =
    snapshot && prior ? <AtTime compact={compact} prior={prior} snapshot={snapshot} /> : null;
  const missing = !prior && !query.error && (
    <output className="snapshot-status">{snapshot ? "此時沒有池況資料" : "讀取池況中"}</output>
  );
  const toolbar = (
    <div className="replay-top">
      <button
        className="return-live"
        aria-label="回到即時總覽"
        type="button"
        onClick={() => void navigate({ to: "/" })}
      >
        <ArrowLeft size={17} />
        <span>
          回到即時<span>總覽</span>
        </span>
      </button>
      {compact ? <SitePicker /> : <span className="read-only">唯讀 · 台北時間</span>}
    </div>
  );
  return (
    <div className="field-workspace replay">
      {!compact && (
        <div className="field-detail">
          <header className="replay-heading">
            <h1>場域回看</h1>
            <SitePicker />
          </header>
          {info ?? missing}
        </div>
      )}
      <section className="field-canvas" aria-label="歷史場域" aria-busy={query.isFetching}>
        {compact ? <HandheldTitle>{toolbar}</HandheldTitle> : toolbar}
        <div className="plan-head">
          <div className="time-selector">
            <Button
              className="icon-btn"
              variant="ghost"
              aria-label="前一天"
              disabled={time.slice(0, 10) <= "1900-01-01"}
              onClick={() => focus(new Date(at - day))}
            >
              <ChevronLeft size={17} />
            </Button>
            <h2 aria-live="polite">
              <button
                className="moment-button"
                type="button"
                aria-haspopup="dialog"
                onClick={() => edit(compact ? "reel" : "native")}
              >
                <CalendarClock size={18} />
                <time dateTime={snapshot?.at ?? timestamp(time)}>
                  <span>{shown.slice(0, 10)}</span> <span>{shown.slice(11)}</span>
                </time>
                <ChevronDown size={14} />
              </button>
            </h2>
            <Button
              className="icon-btn"
              variant="ghost"
              aria-label="後一天"
              disabled={time.slice(0, 10) >= today()}
              onClick={() => focus(new Date(at + day))}
            >
              <ChevronRight size={17} />
            </Button>
          </div>
          <span className="days-ago">
            {query.isPlaceholderData ? "更新中" : days ? days + " 天前" : "今日"}
          </span>
          {!compact && (
            <div className="legend">
              {(["active", "holding", "empty", "disabled"] as const).map((s) => (
                <span key={s}>
                  <i className={s} />
                  {statusNames[s]}
                  <strong>{snapshot?.ponds.filter((p) => p.status === s).length ?? "—"}</strong>
                </span>
              ))}
            </div>
          )}
        </div>
        {!snapshot && query.error ? (
          <Problem error={query.error} retry={() => void query.refetch()} />
        ) : (
          <MapFrame
            history
            relief={relief}
            key={site + relief}
            ponds={snapshot?.ponds ?? []}
            pick={choose}
          >
            <Segments
              floating
              name="回看檢視"
              value={relief ? "map" : "flat"}
              choose={setView}
              items={display}
            />
          </MapFrame>
        )}
        <div className="history-ruler">
          <label className="range-window">
            {range} 天<ChevronDown size={14} />
            <select
              value={range}
              aria-label="時間軸範圍"
              onChange={(e) => {
                const n = Number(e.target.value) as WindowDays;
                setRange(n);
                windowFor(at, n);
              }}
            >
              {[7, 30, 180].map((n) => (
                <option key={n} value={n}>
                  {n} 天
                </option>
              ))}
            </select>
          </label>
          <TimeTrack at={at} end={until} range={range} onJump={focus} present={until === end} />
        </div>
      </section>
      {compact && missing && (
        <div className="pond-peek" data-placeholder="">
          <div className="peek-expand">
            <b>{selected.code}</b>
            {missing}
          </div>
          <div className="peek-data" aria-hidden="true" />
        </div>
      )}
      {compact && prior && (
        <PondStrip
          source={summary}
          pond={prior}
          expand={() => show(true)}
          water={latestReadings(
            prior.water && prior.waterAt ? [{ data: prior.water, at: prior.waterAt }] : [],
          )}
        />
      )}
      <Dialog
        open={detail && !!prior}
        onOpenChange={show}
        origin={{ source: summary, label: selected.code }}
        title={selected.code + " 當時池況"}
      >
        {info}
      </Dialog>
      <TimeSheet
        open={precise === "reel"}
        onOpenChange={() => edit(null)}
        title="回看時間"
        action="前往"
        value={time}
        seconds
        min="1900-01-01T00:00"
        onChange={(next) => focus(new Date(timestamp(next)))}
      />
      <Dialog
        open={precise === "native"}
        onOpenChange={() => edit(null)}
        title="回看時間"
        footer={
          <Button type="submit" form="precise-time" variant="primary">
            前往這個時間
          </Button>
        }
      >
        <form
          id="precise-time"
          onSubmit={(e) => {
            e.preventDefault();
            const value = new FormData(e.currentTarget).get("at");
            if (typeof value !== "string") return;
            focus(new Date(timestamp(value)));
            edit(null);
          }}
        >
          <Field label="回看時間（台北）">
            <input
              type="datetime-local"
              name="at"
              step={1}
              defaultValue={time}
              required
              max={localSecond()}
              min="1900-01-01T00:00"
            />
          </Field>
        </form>
      </Dialog>
    </div>
  );
}
