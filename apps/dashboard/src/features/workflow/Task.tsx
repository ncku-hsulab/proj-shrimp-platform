import { BeforeClosure } from "./BeforeClosure";
import { useDailyFeed, labelOfFeed } from "./useDailyFeed";
import { lazy, Suspense, useState } from "react";
import { Link, Navigate } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Printer, ScanLine, Rows3 } from "lucide-react";
import { Button } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState, useWorkspaceWriter } from "@/app/state";
import { Empty, Loading, Problem } from "@/components/States";
import { SearchBox } from "@/components/FarmControls";
import { RoundsDialog } from "@/features/rounds/RoundsDialog";
import { isFormKind } from "@/features/paper/context";
import { useJump } from "@/hooks/useJump";
import {
  actions,
  editorKinds,
  eligiblePond,
  inStage,
  phaseFor,
  stageLabel,
  type Action,
  type Assignment,
  type Scope,
} from "@/lib/workflow";
import { fmt, balance, getBatch, matchesPond, writable, statusNames } from "@/lib/farm";
import { formatTime, shortDate } from "@/lib/time";
import type { Pond } from "@/api/types";
import "./task.css";

const Individuals = lazy(() => import("./Individuals"));

function reading(p: Pond, task: Assignment) {
  if (task === "sample") {
    const sample = p.sample;
    return p.sampleAt && sample?.totalWeightG !== undefined && sample.sampleCount
      ? shortDate(p.sampleAt) + " · " + fmt(sample.totalWeightG / sample.sampleCount) + " g"
      : "—";
  }
  if (task === "water") return p.waterAt ? formatTime(p.waterAt) : "—";
  if (task === "feed") {
    if (!p.todayFeeds) return "未登記";
    return p.otherUnits || !p.hasWeight ? p.todayFeeds + " 筆" : fmt(p.todayGrams) + " g";
  }
  if (task === "close" && !balance(p)) return "可封存";
  if (task === "lifecycle" || !p.cycleId) return statusNames[p.status];
  return fmt(balance(p)) + " 尾";
}

function PondAssignments({
  task,
  stage,
  ponds,
}: {
  task: Assignment;
  stage: Scope;
  ponds: Pond[];
}) {
  const { site, board, user, edit, select, inspect } = useApp();
  const jump = useJump();
  const canWrite = writable(user, site);
  const [pending, review] = useState<Pond>();
  const [rounds, show] = useState(false);
  const [text, search] = useWorkspaceState("task-search/" + site + "/" + stage + "/" + task, "");
  const mode = task === "water" || (task === "feed" && site === "hualien") ? task : undefined;
  const daily = mode === "feed";
  const feed = useDailyFeed(daily);
  const all = ponds.filter((p) => eligiblePond(p, task));
  const visible = all.filter(
    (p) =>
      (!daily || !feed.valid || (p.openedAt && p.openedAt.slice(0, 10) <= feed.day)) &&
      matchesPond(p, text, board.batches),
  );
  const closing = task === "close";
  const ready = closing ? visible.filter((p) => balance(p) === 0) : visible;
  const waiting = closing ? visible.filter((p) => balance(p) > 0) : [];
  const kind = editorKinds[task];
  function begin(p: Pond) {
    if (daily && !feed.ready(p)) return;
    select(site, p.code);
    const original = daily ? feed.existing(p) : undefined;
    if (original) return inspect(original);
    if (!canWrite) return jump.records({ site, pond: p.code, kind });
    if (closing && balance(p) > 0) return review(p);
    edit({
      pond: p,
      kind,
      assignment: task,
      send: task === "send",
      feedDay: daily ? feed.day : undefined,
    });
  }
  function row(p: Pond) {
    const batches = [
      ...new Set(p.holdings.map((h) => getBatch(board, h.batchId)?.name).filter(Boolean)),
    ];
    return (
      <button
        type="button"
        key={p.code}
        disabled={daily && !feed.ready(p)}
        onClick={() => begin(p)}
      >
        <span>
          <strong>{p.code}</strong>
          <small>{batches.length ? batches.join("、") : p.zone}</small>
        </span>
        <span>
          {daily ? (feed.ready(p) ? labelOfFeed(feed.existing(p)) : "…") : reading(p, task)}
        </span>
        <ChevronRight size={16} aria-hidden />
      </button>
    );
  }
  if (!all.length)
    return (
      <Empty
        title={task === "stock" ? "目前沒有空池" : "這個階段沒有可用的池位"}
        detail={task === "close" ? "目前沒有開啟中的池期。" : "請檢查池況與在池批次。"}
      />
    );
  return (
    <>
      {daily && (
        <div className="daily-day">
          <label>
            作業日期
            <input
              type="date"
              min="1900-01-01"
              max={feed.today}
              value={feed.day}
              onChange={(e) => feed.setDay(e.target.value)}
            />
          </label>
          {feed.valid && feed.query.data && (
            <span>
              已登記 {visible.filter((p) => feed.existing(p)).length} / {visible.length}
            </span>
          )}
        </div>
      )}
      <div className="assignment-tools">
        <SearchBox
          value={text}
          onChange={search}
          onEnter={() => {
            if (visible.length === 1) begin(visible[0]);
          }}
        />
        {canWrite && mode && (
          <Button size="sm" disabled={daily && !feed.valid} onClick={() => show(true)}>
            <Rows3 size={16} />
            批次登記
          </Button>
        )}
      </div>
      <div className="assignment-label">
        <span>
          {canWrite ? (closing ? "可封存" : "選擇池位") : "查看紀錄"} · {ready.length}
        </span>
        <span>
          {task === "water"
            ? "上次量測"
            : task === "sample"
              ? "前次均重"
              : task === "feed"
                ? daily
                  ? "實投量"
                  : "今日投料"
                : ""}
        </span>
      </div>
      {daily &&
        (!feed.valid ? (
          <p role="alert" className="warning">
            請選擇有效作業日
          </p>
        ) : feed.query.error ? (
          <Problem error={feed.query.error} retry={() => void feed.query.refetch()} />
        ) : null)}
      <div className="assignment-list">
        {ready.map(row)}
        {waiting.length > 0 && (
          <>
            <h2 className="closure-label">待結清 · {waiting.length}</h2>
            {waiting.map(row)}
          </>
        )}
        {pending && (
          <BeforeClosure
            pond={pending}
            nursery={stage === "dispatch"}
            close={() => review(undefined)}
          />
        )}
        {!visible.length && <Empty title="沒有符合的池位" detail="請改用其他池號或批次搜尋。" />}
      </div>
      {rounds && mode && (
        <RoundsDialog
          scope={{ mode, stage, date: daily ? feed.day : undefined }}
          close={() => show(false)}
        />
      )}
    </>
  );
}

export function Task({ stage, task }: { stage: Scope; task: Action }) {
  const { board, site, user } = useApp();
  const write = useWorkspaceWriter();
  const canWrite = writable(user, site);
  const ponds = board.ponds.filter((p) => inStage(p, site, stage));
  const assignment = Object.hasOwn(editorKinds, task);
  if (!assignment && task !== "weigh" && task !== "tag") return <Navigate to="/" replace />;
  return (
    <section className="task-page">
      <header className="task-header">
        <Link
          className="task-back"
          to="/"
          onClick={() => {
            if (stage !== "field") write("stage/" + site, stage);
            if (stage === "grow") write("phase/" + site, phaseFor(task));
          }}
        >
          <ChevronLeft size={17} />
          {stageLabel[stage]}
        </Link>
        {canWrite && isFormKind(task) && (
          <nav aria-label="紙本輸入">
            <Link
              to="/tasks/$stage/$task"
              params={{ stage, task }}
              search={{ paper: "issue" }}
              aria-label={"列印" + actions[task] + "紙單"}
              title="列印紙單"
            >
              <Printer size={19} />
            </Link>
            <Link
              to="/tasks/$stage/$task"
              params={{ stage, task }}
              search={{ paper: "scan" }}
              aria-label={"掃描" + actions[task] + "紙單"}
            >
              <ScanLine size={19} />
              掃描
            </Link>
          </nav>
        )}
      </header>
      <h1>{actions[task]}</h1>
      {task === "weigh" || task === "tag" ? (
        <Suspense fallback={<Loading />}>
          <Individuals task={task} ponds={ponds} />
        </Suspense>
      ) : (
        <PondAssignments task={task as Assignment} stage={stage} ponds={ponds} />
      )}
    </section>
  );
}
