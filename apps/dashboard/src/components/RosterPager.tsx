import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import "./roster-pager.css";

function subscribe(change: () => void) {
  window.addEventListener("resize", change);
  return () => window.removeEventListener("resize", change);
}

// A compact row of results above the trace on small screens. The desktop
// roster shares the page's one scroll axis with the selected record.
function capacity() {
  if (window.innerWidth <= 960)
    return window.innerWidth < 490 ? 2 : window.innerWidth < 720 ? 3 : 4;
  return Math.min(12, Math.max(4, Math.floor((window.innerHeight - 270) / 58)));
}

export function useRosterPage(count: number, selected: number, scope: string) {
  const size = useSyncExternalStore(subscribe, capacity, () => 6);
  const [browse, setBrowse] = useState<{ scope: string; offset: number }>();
  const current = Math.floor(Math.max(0, selected) / size) * size;
  const last = Math.max(0, Math.ceil(count / size) - 1) * size;
  // Browsing another page must never switch the profile or trigger a query.
  const start =
    browse?.scope === scope ? Math.min(last, Math.floor(browse.offset / size) * size) : current;
  return {
    count,
    size,
    start,
    current,
    end: Math.min(start + size, count),
    turn: (offset?: number) => {
      setBrowse(offset === undefined || offset === current ? undefined : { scope, offset });
    },
  };
}

export function RosterPager({
  page,
  label,
}: {
  page: ReturnType<typeof useRosterPage>;
  label: string;
}) {
  const { start, end, count, size, current, turn } = page;
  if (count <= size) return null;
  return (
    <fieldset className="roster-pager" aria-label={label + "分頁"}>
      <button
        type="button"
        aria-label="上一頁"
        disabled={!start}
        onClick={() => turn(start - size)}
      >
        <ChevronLeft size={16} />
      </button>
      <div className="roster-range" aria-live="polite" aria-atomic="true">
        {current === start ? (
          <span>
            {start + 1}–{end} / {count}
          </span>
        ) : (
          <button
            type="button"
            aria-label={"回到已選" + label + "，第 " + (start + 1) + "–" + end + " / " + count}
            title={"回到已選" + label}
            onClick={() => turn()}
          >
            {start + 1}–{end} / {count}
          </button>
        )}
      </div>
      <button
        type="button"
        aria-label="下一頁"
        disabled={end === count}
        onClick={() => turn(start + size)}
      >
        <ChevronRight size={16} />
      </button>
    </fieldset>
  );
}
