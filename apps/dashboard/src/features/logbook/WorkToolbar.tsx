import { useCallback, useId, useLayoutEffect, useRef, type RefObject } from "react";
import {
  AlarmClock,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  FlaskConical,
  List,
  SlidersHorizontal,
  Wheat,
} from "lucide-react";
import { DatePicker, Segments, Selector } from "@ui";
import type { Logbook, WorkItem, WorkStart } from "@/api/types";
import { useApp } from "@/app/context";
import { SearchBox } from "@/components/FarmControls";
import { WorkbookButton } from "@/components/WorkbookButton";
import { useCompact } from "@/hooks/useCompact";
import {
  categories,
  supportsWork,
  workbook,
  priority,
  adjacentMonth,
  type View,
  type Sort,
} from "./records";
import type { WorkFilters } from "./useWorkFilters";

const views = [
  { id: "all", label: "工作單", Icon: List },
  { id: "priority", label: "優先追蹤", Icon: AlarmClock },
  { id: "open", label: "待處理", Icon: CircleDashed },
  {
    id: "preparation",
    label: (
      <>
        備餌<span className="work-view-tail">庫存</span>
      </>
    ),
    Icon: Wheat,
  },
  {
    id: "algae",
    label: (
      <>
        藻房<span className="work-view-tail">月計</span>
      </>
    ),
    Icon: FlaskConical,
  },
] as const;

function WorkViews({
  site,
  items,
  day,
  tab,
  choose,
}: {
  site: WorkStart["site"];
  items: WorkItem[];
  day: string;
  tab: View;
  choose: (view: View) => void;
}) {
  const counts: Record<View, number> = {
    all: items.length,
    priority: 0,
    open: 0,
    preparation: 0,
    algae: 0,
  };
  for (const item of items) {
    if (priority(item, day)) counts.priority++;
    if (item.status === "open") counts.open++;
    const kind = item.start.kind;
    if (kind === "preparation" || kind === "algae") counts[kind]++;
  }
  const itemsByView = views
    .filter(({ id }) => supportsWork(site, id))
    .map(({ id, label, Icon }) => ({
      value: id,
      label: (
        <>
          <Icon size={15} aria-hidden />
          <span>{label}</span>
          <small data-priority={(id === "priority" && counts[id] > 0) || undefined}>
            {counts[id]}
          </small>
        </>
      ),
    }));
  return (
    <div className="work-views">
      <Segments
        name="場務檢視"
        indicator="capsule"
        value={tab}
        items={itemsByView}
        choose={choose}
      />
    </div>
  );
}

function WorkPeriod({ filters }: { filters: WorkFilters }) {
  const { month, max, valid, pick } = filters;
  return (
    <div className="work-period">
      <button
        type="button"
        disabled={!valid || month === "1900-01"}
        aria-label="上個月"
        onClick={() => pick(adjacentMonth(month, -1))}
      >
        <ChevronLeft size={15} aria-hidden />
      </button>
      <DatePicker
        clearable={false}
        kind="month"
        aria-label="作業月份"
        min="1900-01"
        max={max}
        value={month}
        onValueChange={pick}
      />
      <button
        type="button"
        disabled={!valid || month === max}
        aria-label="下個月"
        onClick={() => pick(adjacentMonth(month, 1))}
      >
        <ChevronRight size={15} aria-hidden />
      </button>
      {month !== max && (
        <button type="button" className="work-now" onClick={() => pick(max)}>
          本月
        </button>
      )}
    </div>
  );
}

function WorkCriteria({ site, filters }: { site: WorkStart["site"]; filters: WorkFilters }) {
  const { specific, filter, setFilter, order, sort } = filters;
  return (
    <div className="work-criteria">
      {!specific && (
        <Selector
          value={filter}
          aria-label="工作類別"
          onValueChange={(nextChoice) => setFilter(nextChoice as WorkStart["kind"] | "")}
        >
          <option value="">所有類別</option>
          {Object.entries(categories)
            .filter(([k]) => supportsWork(site, k))
            .map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
        </Selector>
      )}
      <Selector
        aria-label="清單排序"
        value={order}
        onValueChange={(nextChoice) => sort(nextChoice as Sort)}
      >
        <option value="priority">依優先順序</option>
        <option value="latest">依更新時間</option>
      </Selector>
    </div>
  );
}

type ToolbarProps = {
  appliedSearch: string;
  filters: WorkFilters;
  book?: Logbook;
  day: string;
  table: RefObject<HTMLDivElement | null>;
};

export function WorkToolbar({ filters, book, day, table, appliedSearch }: ToolbarProps) {
  const { site, user } = useApp();
  const { month, valid, tab, show, search, setSearch, expanded, expand } = filters;
  const compact = useCompact();
  const criteria = useId();
  const conditions = <WorkCriteria site={site} filters={filters} />;
  const tools = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLButtonElement>(null);
  // Restore the first matching result when a sticky control changes the
  // query, but leave the router's saved position untouched on mount.
  const query = [month, tab, filters.order, filters.filter, search].join("/");
  const shown = useRef(query);
  useLayoutEffect(() => {
    if (shown.current === query) return;
    shown.current = query;
    const list = table.current;
    const controls = tools.current;
    if (
      list &&
      controls &&
      list.getBoundingClientRect().top < controls.getBoundingClientRect().bottom - 1
    )
      list.scrollIntoView({ block: "start" });
  }, [query, table]);

  // Enter can arrive while React is still filtering the previous list.
  // Focus only the matching render, and only if the user is still searching.
  const requestedSearch = useRef<string | null>(null);
  const focusRow = useCallback(() => {
    if (requestedSearch.current !== appliedSearch) return;
    requestedSearch.current = null;
    const input = tools.current?.querySelector<HTMLInputElement>('input[type="search"]:focus');
    if (input?.value === appliedSearch)
      table.current
        ?.querySelector<HTMLButtonElement>("button.work-row:not([data-folded] *)")
        ?.focus();
  }, [appliedSearch, table]);
  useLayoutEffect(focusRow, [focusRow]);
  const toolbar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = toolbar.current;
    if (!element) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.isComposing || event.keyCode === 229 || event.defaultPrevented || event.repeat)
        return;
      const target = event.target;
      if (event.key === "Enter" && target instanceof HTMLInputElement && target.type === "search") {
        // WebKit can otherwise activate the newly focused button with this same Enter.
        event.preventDefault();
        requestedSearch.current = target.value;
        focusRow();
      } else if (expanded && event.key === "Escape") {
        event.preventDefault();
        expand(false);
        menu.current?.focus();
      }
    }
    element.addEventListener("keydown", onKeyDown);
    return () => element.removeEventListener("keydown", onKeyDown);
  }, [expand, expanded, focusRow]);

  return (
    <div className="work-toolbar" ref={toolbar}>
      <div className="work-tools" ref={tools}>
        <WorkViews tab={tab} site={site} day={day} items={book?.items ?? []} choose={show} />
        <div
          className="work-filters"
          onFocusCapture={(e) => {
            if (compact && e.target instanceof HTMLInputElement) expand(false);
          }}
        >
          <SearchBox
            value={search}
            onChange={(text) => {
              requestedSearch.current = null;
              setSearch(text);
            }}
            placeholder="搜尋工作單"
          />
          <button
            type="button"
            className="work-expand"
            data-applied={!!filters.filter || filters.order !== "priority" || undefined}
            aria-expanded={expanded}
            aria-controls={criteria}
            ref={menu}
            onClick={() => expand(!expanded)}
          >
            <SlidersHorizontal size={16} aria-hidden />
            <span className="work-expand-label">篩選</span>
            <span className="work-expand-date">
              {valid ? month.replace("-", ".") : "月份"}
              <span className="sr-only">月份、篩選與匯出</span>
            </span>
          </button>
          {!compact && (
            <div id={criteria} className="work-query-options" inert={!expanded}>
              {conditions}
            </div>
          )}
        </div>
      </div>
      <div className="work-reveal" data-visible={expanded}>
        <div>
          <div className="work-options" id={compact ? criteria : undefined}>
            {compact && conditions}
            <WorkPeriod filters={filters} />
            <div className="work-download">
              <WorkbookButton
                name={(user.demo ? "示範_" : "") + site + "_場務_" + month}
                disabled={!book?.items.length}
                sheets={() => (book ? workbook(book, user.demo) : [])}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
