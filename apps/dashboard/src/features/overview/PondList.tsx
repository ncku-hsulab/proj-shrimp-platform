import { useMemo } from "react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import type { Pond } from "@/api/types";
import { balance, fmt, getBatch, statusNames } from "@/lib/farm";
import { formatTime } from "@/lib/time";
import { Status } from "@/components/FarmControls";
import { Empty } from "@/components/States";
const helper = createColumnHelper<Pond>();
export function PondList({ ponds, pick }: { ponds: Pond[]; pick: (code: string) => void }) {
  const { board, selected } = useApp();
  const [sorting, setSorting] = useWorkspaceState<SortingState>("pondSorting", []);
  const columns = useMemo(
    () => [
      helper.accessor("code", {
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
        header: "水溫 °C",
        cell: (c) => fmt(c.getValue()),
      }),
      helper.accessor((p) => p.water?.oxygen, {
        id: "oxygen",
        header: "溶氧 mg/L",
        cell: (c) => fmt(c.getValue()),
      }),
      helper.accessor("latestAt", {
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
  if (!ponds.length)
    return <Empty title="找不到符合的池位" detail="可改用池號、家系或區域搜尋。" />;
  return (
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
          {table.getRowModel().rows.map((r) => (
            <tr key={r.id} className={r.id === selected.code ? "selected-row" : undefined}>
              {r.getVisibleCells().map((cell) => (
                <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
