import { useState, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  History,
  Radio,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import { Selector, Button, Dialog } from "@ui";
import { TimeSheet } from "@/components/TimeField";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { useCompact } from "@/hooks/useCompact";
import { dayCount, localInput, localSecond, defaultSnapshot, timestamp, today } from "@/lib/time";
import { latestReadings } from "@/lib/water";

import { Problem } from "@/components/States";
import { AtTime } from "./AtTime";

import { PondStrip } from "./PondPeek";
import { TimeTrack, type WindowDays } from "./Ruler";
import "./overview.css";
import "./history.css";

const day = 86400_000;

export function useReplay(initial: boolean) {
  const { site, select, selected, queries, user } = useApp();
  const [active, setActive] = useState(initial);
  const [time, change] = useWorkspaceState("snapshotTime", defaultSnapshot);
  const summary = useRef<HTMLDivElement>(null);
  const [detail, show] = useState(false);
  const [precise, edit] = useState(false);
  const [end, setEnd] = useState(() =>
    Math.max(Math.floor(Date.now() / 1000) * 1000, Date.parse(timestamp(time))),
  );
  const [range, setRange] = useState<WindowDays>(() =>
    !initial ? 7 : dayCount(time) > 30 ? 180 : dayCount(time) > 7 ? 30 : 7,
  );
  const at = Date.parse(timestamp(time));
  const [until, setUntil] = useState(() =>
    initial && at < end - range * day ? at + (range * day) / 2 : end,
  );
  function windowFor(next: number, width: WindowDays) {
    const latest = Math.max(end, Math.floor(Date.now() / 1000) * 1000);
    setEnd(latest);
    setUntil(next < latest - width * day ? next + (width * day) / 2 : latest);
  }
  const compact = useCompact();
  const query = useQuery({
    ...queries.history(site, timestamp(time)),
    enabled: active,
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
    setActive(true);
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
  const live = (
    <button
      type="button"
      className="return-live"
      onClick={() => {
        const now = Date.now();
        setEnd(now);
        setUntil(now);
        setRange(7);
        setActive(false);
        show(false);
      }}
    >
      <Radio size={16} />
      回到現在
    </button>
  );
  const clock = (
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
            onClick={() => edit(true)}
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
    </div>
  );
  function refresh() {
    if (active || until !== end) return;
    const now = Date.now();
    setEnd(now);
    setUntil(now);
  }
  const ruler = (
    <div className="history-ruler">
      {!active ? (
        <button
          type="button"
          className="time-link"
          onClick={() => focus(new Date(until === end ? Date.now() : until))}
        >
          <History size={18} />
          <span>
            場域回看
            <small>{until === end ? "近七天" : localInput(new Date(until)).slice(0, 7)}</small>
          </span>
        </button>
      ) : (
        <Selector
          className="range-window"
          value={range}
          aria-label="時間軸範圍"
          onValueChange={(nextChoice) => {
            const n = Number(nextChoice) as WindowDays;
            setRange(n);
            windowFor(at, n);
          }}
        >
          {[7, 30, 180].map((n) => (
            <option key={n} value={n}>
              {n} 天
            </option>
          ))}
        </Selector>
      )}
      <TimeTrack
        onStart={refresh}
        at={active ? at : end}
        end={until}
        range={range}
        onJump={focus}
        latest={end}
        pan={setUntil}
      />
    </div>
  );
  const overlay = active && (
    <>
      {compact && query.error && <Problem error={query.error} retry={() => void query.refetch()} />}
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
          archive={user.archive}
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
        open={precise}
        onOpenChange={edit}
        title="回看時間"
        action="前往"
        value={time}
        seconds
        min="1900-01-01T00:00"
        onChange={(next) => focus(new Date(timestamp(next)))}
      />
    </>
  );
  return {
    active,
    choose,
    clock,
    live,
    ruler,
    overlay,
    busy: query.isFetching,
    ponds: snapshot?.ponds ?? [],
    info: query.error ? (
      <Problem error={query.error} retry={() => void query.refetch()} />
    ) : (
      (info ?? missing)
    ),
  };
}
