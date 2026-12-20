import { useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ExpandedState,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { MonthRow } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { useJump } from "@/hooks/useJump";
import { monthColumns } from "./monthColumns";
import { MonthEntry } from "./MonthEntry";
import { type View } from "./summary";

type Props = {
  rows: MonthRow[];
  month: string;
  view: View;
  batches: Map<string, string>;
  controls?: ReactNode;
  filter?: string;
  search?: string;
};
export function MonthTable({ rows, month, view, batches, controls, filter, search }: Props) {
  const { site, board } = useApp();
  const dock = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const jump = useJump();
  const [sorting, setSorting] = useWorkspaceState<SortingState>("monthSort/" + view, []);
  const [expanded, setExpanded] = useWorkspaceState<ExpandedState>(
    "monthExpand/" + site + "/" + month,
    {},
  );
  const ponds = useMemo(
    () => new Map(board.ponds.filter((p) => p.site === site).map((p) => [p.code, p])),
    [board.ponds, site],
  );
  const columns = useMemo(() => monthColumns(view, batches), [view, batches]);
  // TanStack Table provides reactive row models read during render.
  // oxlint-disable-next-line react/incompatible-library
  const table = useReactTable({
    columns,
    data: rows,
    getRowId: (r) => r.cycle.id,
    getRowCanExpand: (row) =>
      view === "growth" && !!(row.original.fcrBasis || row.original.fcrReason),
    state: { sorting, expanded },
    onSortingChange: setSorting,
    onExpandedChange: setExpanded,
    autoResetExpanded: false,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    defaultColumn: { sortUndefined: "last" },
    enableMultiSort: false,
  });
  const headers = table.getFlatHeaders();
  const width = table.getTotalSize();
  const sizes = { "--table-width": width + "px", "--metrics": headers.length - 1 } as CSSProperties;
  const columnWidth = (size: number) =>
    ({ "--basis": (100 * size) / width + "%" }) as CSSProperties;

  // Leave route scroll restoration alone. A fresh search or sort should start
  // with the first result, even when invoked halfway down the previous list.
  const mounted = useRef(false);
  useLayoutEffect(() => {
    dock.current?.style.removeProperty("--column-progress");
  }, [view]);
  useLayoutEffect(() => {
    const el = dock.current;
    if (mounted.current && el && el.offsetTop > 0) {
      // The dock is constrained by .month-results. Keep its natural top
      // directly below the shared header after a filter or sort change.
      const top = el.parentElement!.getBoundingClientRect().top;
      const inset = parseFloat(getComputedStyle(el).top);
      if (top < inset) window.scrollBy({ top: top - inset, behavior: "instant" });
    }
    mounted.current = true;
  }, [month, view, filter, search, sorting]);

  // Tabbing backwards in Safari can leave a sort button under the pinned
  // pond column, even with CSS scroll padding on the scroll container.
  function reveal(button: HTMLButtonElement) {
    const head = heading.current;
    const first = head?.querySelector("button");
    if (!head || !first || !scroller.current || first === button) return;
    const cell = button.getBoundingClientRect();
    const start = first.getBoundingClientRect().right;
    const end = head.getBoundingClientRect().right;
    if (cell.left < start) head.scrollLeft += cell.left - start;
    else if (cell.right > end) head.scrollLeft += cell.right - end;
    scroller.current.scrollLeft = head.scrollLeft;
  }

  // A horizontally scrollable ancestor traps position:sticky on both axes.
  // Keep the sort buttons in the page dock and the semantic headers in the table.
  return (
    <>
      <div className="month-dock sticky-edge" ref={dock}>
        {controls}
        {rows.length > 0 && (
          <div
            className="month-sort"
            ref={heading}
            key={view}
            onScroll={(e) => {
              const field = scroller.current;
              if (field && field.scrollLeft !== e.currentTarget.scrollLeft)
                field.scrollLeft = e.currentTarget.scrollLeft;
            }}
          >
            <div className="month-columns" style={sizes}>
              {headers.map((h) => {
                const sort = h.column.getIsSorted();
                const Icon = sort === "asc" ? ArrowUp : sort === "desc" ? ArrowDown : ArrowUpDown;
                return (
                  <button
                    key={h.id}
                    type="button"
                    data-sort={sort || "none"}
                    onFocus={(e) => reveal(e.currentTarget)}
                    style={columnWidth(h.getSize())}
                    onClick={h.column.getToggleSortingHandler()}
                  >
                    <span>{flexRender(h.column.columnDef.header, h.getContext())}</span>
                    <Icon size={13} aria-hidden="true" />
                    {sort && <span className="sr-only">{sort === "asc" ? "遞增" : "遞減"}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {rows.length > 0 && (
          <div className="month-position" style={sizes} aria-hidden="true">
            <i />
          </div>
        )}
      </div>
      {rows.length > 0 && (
        <div
          key={view}
          className="month-scroll"
          ref={scroller}
          onScroll={(e) => {
            const x = e.currentTarget.scrollLeft;
            if (heading.current && heading.current.scrollLeft !== x) heading.current.scrollLeft = x;
            e.currentTarget.toggleAttribute("data-shifted", x > 0);
            const max = e.currentTarget.scrollWidth - e.currentTarget.clientWidth;
            dock.current?.style.setProperty(
              "--column-progress",
              String(max > 0 ? Math.min(1, Math.max(0, x / max)) : 0),
            );
          }}
          data-scroll-restoration-id={"month-table-" + site + "-" + month + "-" + view}
        >
          <table className={"month-table month-" + view} style={sizes}>
            <caption className="sr-only">{month} 各池期月結</caption>
            <thead>
              <tr>
                {headers.map((h) => {
                  const sort = h.column.getIsSorted();
                  return (
                    <th
                      scope="col"
                      key={h.id}
                      style={columnWidth(h.getSize())}
                      aria-sort={
                        sort === "asc" ? "ascending" : sort === "desc" ? "descending" : "none"
                      }
                    >
                      <span className="sr-only">
                        {flexRender(h.column.columnDef.header, h.getContext())}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => {
                const p = ponds.get(row.original.pond);
                return (
                  <MonthEntry
                    key={row.id}
                    row={row}
                    month={month}
                    open={p ? () => jump.report(p, row.original.cycle.id, month) : undefined}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
