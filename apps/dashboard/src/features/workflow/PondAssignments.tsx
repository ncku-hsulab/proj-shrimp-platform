import { CycleStartButton } from "@/components/CycleStartButton";

import { statusLabel } from "@/features/overview/inventory";
import { PondCode } from "@/components/PondCode";
import "./assignment-grid.css";
import { useState } from "react";
import { ChevronRight, Rows3, LayoutGrid, List } from "lucide-react";
import { Button, DatePicker, Segments } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { Empty, Problem } from "@/components/States";
import { SearchBox } from "@/components/FarmControls";
import { RoundsDialog } from "@/features/rounds/RoundsDialog";
import { useCompact } from "@/hooks/useCompact";
import { useJump } from "@/hooks/useJump";
import {
  actionLabel,
  editorKinds,
  eligiblePond,
  type Assignment,
  type Scope,
} from "@/lib/workflow";
import { fmt, balance, getBatch, matchesPond, writable, statusNames } from "@/lib/farm";
import { formatTime, shortDate } from "@/lib/time";
import { doneToday, remaining } from "@/lib/progress";
import type { Pond } from "@/api/types";
import { AssignmentDrafts, assignmentRequest } from "./AssignmentDrafts";
import { BeforeClosure } from "./BeforeClosure";
import { useDailyFeed, labelOfFeed } from "./useDailyFeed";

// Walked pond by pond. Transfers, harvests and closures each need their own decision.
const sequential: Assignment[] = ["water", "feed", "sample", "check", "checklist", "additive"];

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

export function PondAssignments({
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
  const compact = useCompact();
  const canWrite = writable(user, site);
  const [pending, review] = useState<Pond>();
  const [rounds, show] = useState(false);
  const [text, search] = useWorkspaceState("task-search/" + site + "/" + stage + "/" + task, "");
  const mode = task === "water" || (task === "feed" && site === "hualien") ? task : undefined;
  const all = ponds.filter((p) => eligiblePond(p, task));
  const hasCycle = all.some((p) => p.cycleId);
  const daily = hasCycle && mode === "feed";
  const kind = editorKinds[task];
  const requiresReference = (p: Pond) => daily && !!p.cycleId;
  const feed = useDailyFeed(daily);
  const visible = all.filter(
    (p) =>
      (!requiresReference(p) ||
        !feed.valid ||
        (p.openedAt && p.openedAt.slice(0, 10) <= feed.day)) &&
      matchesPond(p, text, board.batches),
  );
  const [view, choose] = useWorkspaceState<"grid" | "list">("assignment-layout/" + site, "grid");
  const grid = view === "grid";
  const closing = task === "close";
  const zoneNames = [...new Set(visible.map((p) => p.zone))];
  const ordered = grid ? zoneNames.flatMap((z) => visible.filter((p) => p.zone === z)) : visible;
  const ready = closing ? visible.filter((p) => balance(p) === 0) : visible;
  const waiting = closing ? visible.filter((p) => balance(p) > 0) : [];
  function begin(p: Pond) {
    if (!canWrite) return jump.records({ site, pond: p.code, kind });
    if (daily && (!feed.valid || (requiresReference(p) && !feed.ready(p)))) return;
    select(site, p.code);
    const original = requiresReference(p) ? feed.existing(p) : undefined;
    if (original) return inspect(original);
    if (closing && balance(p) > 0) return review(p);
    const done = daily
      ? (other: Pond) => !feed.ready(other) || !!feed.existing(other)
      : ["water", "feed", "sample"].includes(task)
        ? (other: Pond) => doneToday(other, task, board.now)
        : undefined;
    edit({
      ...assignmentRequest(p, task, daily ? feed.day : undefined),
      queue: sequential.includes(task) ? remaining(ordered, p.code, done) : undefined,
    });
  }
  function metric(p: Pond) {
    if (!canWrite) return "查看紀錄";
    if (p.pendingInventory) {
      if (
        (task === "water" && p.waterAt) ||
        (task === "sample" && p.sampleAt) ||
        (task === "feed" && p.todayFeeds)
      )
        return reading(p, task);
      return actionLabel(stage, task);
    }
    if (daily) return feed.ready(p) ? labelOfFeed(feed.existing(p)) : "…";
    return reading(p, task);
  }
  function row(p: Pond) {
    const status = statusLabel(p.pendingInventory, p.status);
    const families = [
      ...new Set(p.holdings.map((h) => getBatch(board, h.batchId)?.family).filter(Boolean)),
    ];
    const batches = [
      ...new Set(p.holdings.map((h) => getBatch(board, h.batchId)?.name).filter(Boolean)),
    ];
    return (
      <button
        type="button"
        key={p.code}
        disabled={canWrite && daily && (!feed.valid || (requiresReference(p) && !feed.ready(p)))}
        onClick={() => begin(p)}
      >
        <span className="assignment-pond">
          <strong>
            <PondCode site={site} code={p.code} />
          </strong>
          {grid && <span className="assignment-family">{families.join("、") || status}</span>}
          <small className={batches.length ? "assignment-zone" : ""}>{p.zone}</small>
          {(!grid || batches.length > 0) && (
            <small className={!batches.length ? "assignment-zone" : ""}>
              {batches.join("、") || (!grid ? status : "—")}
            </small>
          )}
        </span>
        <span>{metric(p)}</span>
        <ChevronRight size={16} aria-hidden />
      </button>
    );
  }
  function zones(list: Pond[]) {
    if (!grid) return list.map(row);
    const names = [...new Set(list.map((p) => p.zone))];
    return names.map((zone) => (
      <section className="assignment-group" key={zone}>
        <h3>{zone}</h3>
        <div>{list.filter((p) => p.zone === zone).map(row)}</div>
      </section>
    ));
  }
  const arrange = (
    <Segments
      indicator="capsule"
      name="池位排列"
      items={[
        {
          value: "grid",
          label: (
            <>
              <LayoutGrid size={15} />
              <span>分區</span>
            </>
          ),
        },
        {
          value: "list",
          label: (
            <>
              <List size={15} />
              <span>清單</span>
            </>
          ),
        },
      ]}
      value={view}
      choose={choose}
    />
  );
  if (!all.length) {
    const needsStock = ponds.some((p) => p.pendingInventory);
    return (
      <>
        <Empty
          title={
            task === "stock"
              ? "目前沒有空池"
              : closing
                ? "沒有可封存的池期"
                : "目前沒有符合條件的池位"
          }
          detail={
            needsStock
              ? "請先核對在池批次與尾數，再進行" + actionLabel(stage, task) + "。"
              : "請檢查池況與在池批次。"
          }
        />
        {needsStock && canWrite && <CycleStartButton inventory="盤點開期" />}
      </>
    );
  }
  return (
    <>
      {daily && (
        <div className="daily-day">
          <div>
            作業日期
            <DatePicker
              aria-label="作業日期"
              clearable={false}
              min="1900-01-01"
              max={feed.today}
              value={feed.day}
              onValueChange={(nextChoice) => feed.setDay(nextChoice)}
            />
          </div>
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
          placeholder={compact ? "搜尋 " + ready.length + " 池" : undefined}
          onEnter={() => {
            if (visible.length === 1) begin(visible[0]);
          }}
        />
        {task !== "stock" && all.some((p) => p.pendingInventory) && (
          <CycleStartButton inventory="盤點開期" />
        )}
        {canWrite && hasCycle && mode && (
          <Button size="sm" disabled={daily && !feed.valid} onClick={() => show(true)}>
            <Rows3 size={16} />
            <span>批次登記</span>
          </Button>
        )}
        {canWrite && (
          <AssignmentDrafts
            key={site + "/" + task + "/" + (daily ? feed.day : "")}
            ponds={all}
            task={task}
            feedDay={daily ? feed.day : undefined}
            canResume={(p) =>
              (!requiresReference(p) || (feed.ready(p) && !feed.existing(p))) &&
              (!closing || balance(p) === 0)
            }
            begin={begin}
          />
        )}
        {compact && arrange}
      </div>
      <div className="assignment-label" data-grid={grid || undefined}>
        <span>
          {canWrite ? (closing ? "可封存" : "選擇池位") : "查看紀錄"} · {ready.length}
        </span>
        {grid && hasCycle && (
          <span className="assignment-metric">
            {task === "water"
              ? "上次量測"
              : task === "feed"
                ? daily
                  ? "實投量"
                  : "今日投料"
                : task === "sample"
                  ? "前次均重"
                  : ""}
          </span>
        )}
        {!compact && arrange}
      </div>
      {!grid && (
        <div className="assignment-label assignment-columns">
          <span>池號</span>
          <span className="assignment-zone">區域</span>
          <span className="assignment-zone">{hasCycle ? "在池批次" : "池況"}</span>
          <span>
            {!hasCycle
              ? "作業"
              : task === "water"
                ? "上次量測"
                : task === "sample"
                  ? "前次均重"
                  : task === "feed"
                    ? daily
                      ? "實投量"
                      : "今日投料"
                    : task === "lifecycle" || task === "stock"
                      ? "池況"
                      : closing
                        ? "結清狀態"
                        : "在池數量"}
          </span>
        </div>
      )}
      {daily &&
        (!feed.valid ? (
          <p role="alert" className="warning">
            請選擇有效作業日
          </p>
        ) : feed.query.error ? (
          <Problem error={feed.query.error} retry={() => void feed.query.refetch()} />
        ) : null)}
      <div key={view} className={"assignment-list " + (grid ? "pond-grid" : "pond-rows")}>
        {zones(ready)}
        {waiting.length > 0 && (
          <>
            <h2 className="closure-label">待結清 · {waiting.length}</h2>
            {zones(waiting)}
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
