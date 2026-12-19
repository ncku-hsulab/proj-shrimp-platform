import { useMemo, type ReactNode } from "react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, ListFilter } from "lucide-react";
import { useCompact } from "@/hooks/useCompact";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import type { Pond } from "@/api/types";
import { balance, fmt, getBatch, statusNames } from "@/lib/farm";
import { formatTime } from "@/lib/time";
import { Status } from "@/components/FarmControls";
import { Empty } from "@/components/States";
const helper = createColumnHelper<Pond>();
const metrics = {
  temp: { label: "水溫", unit: "°C", read: (pond: Pond) => fmt(pond.water?.temperature) },
  oxygen: { label: "溶氧", unit: "mg/L", read: (pond: Pond) => fmt(pond.water?.oxygen) },
  latestAt: {
    label: "最近作業",
    unit: "",
    read: (pond: Pond) => (pond.latestAt ? formatTime(pond.latestAt) : "—"),
  },
  count: {
    label: "帳面尾數",
    unit: "尾",
    read: (pond: Pond) => (pond.cycleId ? fmt(balance(pond)) : "—"),
  },
};
function visibleMetric(id?: string) {
  return id === "temp" || id === "oxygen" || id === "latestAt" ? metrics[id] : metrics.count;
}
export function PondList({
  ponds,
  pick,
  children,
}: {
  ponds: Pond[];
  pick: (code: string) => void;
  children: (first?: string) => ReactNode;
}) {
  const compact = useCompact();
  const { board, selected } = useApp();
  const [sorting, setSorting] = useWorkspaceState<SortingState>("pondSorting", []);
  const columns = useMemo(
    () => [
      helper.accessor("code", {
        sortingFn: "alphanumeric",
        header: "池號",
        cell: (c) => (
          <button type="button" className="inline-link" onClick={() => pick(c.getValue())}>
            {c.getValue()}
          </button>
        ),
      }),
      helper.accessor("zone", { header: "區域" }),
      helper.accessor((p) => statusNames[p.status], {
        id: "status",
        header: "池況",
        cell: (c) => <Status pond={c.row.original} />,
      }),
      helper.accessor((p) => p.holdings.map((h) => getBatch(board, h.batchId)?.name).join("、"), {
        id: "lots",
        header: "批次",
        cell: (c) => c.getValue() || "—",
      }),
      helper.accessor(balance, { id: "count", header: "帳面尾數", cell: (c) => fmt(c.getValue()) }),
      helper.accessor((p) => p.water?.temperature, {
        id: "temp",
        sortUndefined: "last",
        header: "水溫 °C",
        cell: (c) => fmt(c.getValue()),
      }),
      helper.accessor((p) => p.water?.oxygen, {
        id: "oxygen",
        sortUndefined: "last",
        header: "溶氧 mg/L",
        cell: (c) => fmt(c.getValue()),
      }),
      helper.accessor("latestAt", {
        sortUndefined: "last",
        header: "最近作業",
        cell: (c) => (c.getValue() ? formatTime(c.getValue()!) : "—"),
      }),
    ],
    [board, pick],
  );
  // The table owns reactive row functions. No React Compiler is enabled.
  // oxlint-disable-next-line react/incompatible-library
  const table = useReactTable({
    columns,
    data: ponds,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getRowId: (p) => p.code,
  });
  const rows = table.getRowModel().rows;
  const search = children(rows[0]?.id);
  if (!ponds.length)
    return (
      <>
        {search}
        <Empty title="找不到符合的池位" detail="可改用池號、家系或區域搜尋。" />
      </>
    );
  if (compact) {
    const sort = sorting[0];
    const metric = visibleMetric(sort?.id);
    return (
      <>
        {search}
        <div className="stream-head">
          <label>
            <ListFilter size={15} />
            {sort ? String(table.getColumn(sort.id)?.columnDef.header) : "依場內順序"}
            <select
              aria-label="清單排序"
              value={sort?.id ?? ""}
              onChange={(e) =>
                setSorting(e.target.value ? [{ id: e.target.value, desc: false }] : [])
              }
            >
              <option value="">依場內順序</option>
              {table.getAllLeafColumns().map((col) => (
                <option key={col.id} value={col.id}>
                  {String(col.columnDef.header)}
                </option>
              ))}
            </select>
          </label>
          {sort && (
            <button
              type="button"
              aria-label={sort.desc ? "改為遞增" : "改為遞減"}
              onClick={() => setSorting([{ ...sort, desc: !sort.desc }])}
            >
              {sort.desc ? <ArrowDown size={14} /> : <ArrowUp size={14} />}
            </button>
          )}
          <span>{metric.label}</span>
        </div>
        <ul className="pond-stream" data-scroll-restoration-id="pond-stream" aria-label="池位">
          {rows.map((row) => {
            const pond = row.original;
            const lots = row.getValue<string>("lots");
            const sub = lots || pond.zone;
            const value = metric.read(pond);
            const { unit } = metric;
            return (
              <li key={row.id}>
                <button
                  type="button"
                  className="stream-pond"
                  aria-current={selected.code === row.id ? "true" : undefined}
                  onClick={() => pick(row.id)}
                >
                  <span className="stream-code">
                    <strong>{row.id}</strong>
                    <small>{sub}</small>
                  </span>
                  <span className={"stream-status " + pond.status}>
                    {statusNames[pond.status]}
                    {pond.attention && <small>待追蹤</small>}
                  </span>
                  <span className="stream-reading">
                    {value}
                    {value !== "—" && unit && <small>{unit}</small>}
                  </span>
                  <ChevronRight size={15} />
                </button>
              </li>
            );
          })}
        </ul>
      </>
    );
  }
  return (
    <>
      {search}
      <div className="scroll-table pond-list" data-scroll-restoration-id="pond-list">
        <table>
          <thead>
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((h) => (
                  <th
                    key={h.id}
                    aria-sort={
                      h.column.getIsSorted() === "asc"
                        ? "ascending"
                        : h.column.getIsSorted() === "desc"
                          ? "descending"
                          : "none"
                    }
                  >
                    <button type="button" onClick={h.column.getToggleSortingHandler()}>
                      {flexRender(h.column.columnDef.header, h.getContext())}{" "}
                      {h.column.getIsSorted() === "asc" ? (
                        <ArrowUp size={13} />
                      ) : h.column.getIsSorted() === "desc" ? (
                        <ArrowDown size={13} />
                      ) : (
                        <ArrowUpDown size={12} />
                      )}
                    </button>
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.id === selected.code ? "selected-row" : undefined}>
                {r.getVisibleCells().map((cell) => (
                  <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
