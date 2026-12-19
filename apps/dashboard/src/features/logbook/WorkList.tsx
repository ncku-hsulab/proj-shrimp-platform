import { useState, type KeyboardEvent } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  BrushCleaning,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  FlaskConical,
  NotebookPen,
  UsersRound,
  Wheat,
  Wrench,
} from "lucide-react";
import type { WorkItem, WorkUpdate } from "@/api/types";
import { useWorkspaceState } from "@/app/state";
import { fmt } from "@/lib/farm";
import { formatTime, shortDate } from "@/lib/time";
import { categories, priority, matchingStep, states, workGroups, type Sort } from "./records";

const symbols = {
  handover: ArrowRightLeft,
  incident: AlertTriangle,
  maintenance: Wrench,
  cleaning: BrushCleaning,
  visit: UsersRound,
  algae: FlaskConical,
  preparation: Wheat,
  other: Ellipsis,
};
interface Props {
  items: WorkItem[];
  day: string;
  sort: Sort;
  search: string;
  active: string;
  inspect: (id: string) => void;
}

function moveFocus(event: KeyboardEvent<HTMLButtonElement>) {
  if (
    !["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key) ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey
  )
    return;
  const button = event.currentTarget;
  const rows = Array.from(
    button.closest(".work-table")?.querySelectorAll<HTMLButtonElement>("button.work-row") ?? [],
  );
  const index = rows.indexOf(button);
  const target =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? rows.length - 1
        : index + (event.key === "ArrowDown" ? 1 : -1);
  event.preventDefault();
  rows[target]?.focus();
}

function WorkRow({
  item,
  day,
  search,
  inspect,
  active,
}: Omit<Props, "items" | "sort"> & { item: WorkItem }) {
  const w = item.start;
  const [saved] = useWorkspaceState<WorkUpdate | undefined>("reply-" + w.id, undefined);
  const last = matchingStep(item, search) ?? item.steps.at(-1);
  const previous = last && last !== item.steps.at(-1);
  const reason = priority(item, day);
  const Icon = symbols[w.kind];
  const deadline =
    reason === "late" && w.due
      ? "逾期 · " + shortDate(w.due)
      : reason === "today"
        ? "今日到期"
        : w.due && item.status === "open"
          ? "期限 " + shortDate(w.due)
          : "";
  return (
    <button
      type="button"
      className="work-row"
      data-selected={w.id === active || undefined}
      data-priority={reason}
      onKeyDown={moveFocus}
      onClick={() => inspect(w.id)}
      aria-haspopup="dialog"
    >
      <span className="work-kind">
        <Icon size={15} aria-hidden />
        {categories[w.kind]}
      </span>
      <span className="work-text">
        <strong>
          {saved && item.status !== "void" && (
            <span className="work-draft">
              <NotebookPen size={13} aria-hidden />
              草稿
            </span>
          )}
          {w.title}
        </strong>
        <small>
          {previous && "先前紀錄 · "}
          {last?.detail ?? w.detail}
        </small>
      </span>
      <span className="work-place">
        {w.lot ? (
          <>
            <span>{w.lot}</span>
            <small>
              餘 {fmt(item.stock)} {w.unit}
            </small>
          </>
        ) : w.output ? (
          <>
            <span>取用 {fmt(w.output.usedL)} L</span>
            <small>飽滿度 {w.output.grade ?? "—"}</small>
          </>
        ) : (
          <>
            <span>{w.pond || "全場"}</span>
            {w.equipment && <small>{w.equipment}</small>}
          </>
        )}
      </span>
      <span className="work-time">
        <time dateTime={item.updated}>{formatTime(item.updated)}</time>
        <small>{item.steps.at(-1)?.actor}</small>
      </span>
      <span className="work-status" data-status={item.status}>
        <span>{states[item.status]}</span>
        {deadline && <small title={w.due}>{deadline}</small>}
      </span>
      <ChevronRight className="work-arrow" size={15} aria-hidden />
    </button>
  );
}

export function WorkList({ items, sort, ...rest }: Props) {
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  return (
    <div className="work-table" data-scroll-restoration-id="work-table">
      <div className="work-labels" aria-hidden>
        <span>類別</span>
        <span>工作與回覆</span>
        <span>池位與設備</span>
        <span>最後更新</span>
        <span>狀態與期限</span>
      </div>
      {workGroups(items, rest.day, sort).map((group) => (
        <section key={group.key}>
          <h2>
            <button
              type="button"
              className="work-section"
              data-attention={group.key === "priority" || undefined}
              aria-expanded={!folded[group.key]}
              onClick={() => setFolded((prev) => ({ ...prev, [group.key]: !prev[group.key] }))}
            >
              <ChevronDown size={14} aria-hidden />
              {group.name} <span>{group.rows.length}</span>
              {group.key === "priority" && <small>逾期、今日到期或未結案的異常</small>}
            </button>
          </h2>
          {!folded[group.key] &&
            group.rows.map((item) => <WorkRow key={item.start.id} item={item} {...rest} />)}
        </section>
      ))}
    </div>
  );
}
