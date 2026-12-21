import { statusLabel } from "@/features/overview/inventory";
import { ScrollEdge, ScrollStart, Selector } from "@ui";
import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import {
  createColumnHelper,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
  type Table,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUpDown } from "lucide-react";
import { useApp } from "@/app/context";
import { useWorkspaceRef, useWorkspaceState } from "@/app/state";
import type { Pond } from "@/api/types";
import { balance } from "@/lib/farm";
import { Empty } from "@/components/States";
import { PondRow } from "./PondRow";
import "./pond-list.css";

const helper = createColumnHelper<Pond>();

function DirectoryHead({ table }: { table: Table<Pond> }) {
  const sort = table.getState().sorting[0];
  function heading(id: string, title: string, unit?: string) {
    const column = table.getColumn(id)!;
    const order = column.getIsSorted();
    return (
      <button
        type="button"
        className={"stream-" + id}
        aria-label={"依" + title + "排序"}
        aria-pressed={!!order}
        onClick={column.getToggleSortingHandler()}
      >
        {title}
        {unit && <span>{unit}</span>}
      </button>
    );
  }
  return (
    <div className="stream-head">
      <div className="stream-order">
        <Selector
          aria-label="清單排序"
          value={sort?.id ?? ""}
          icon={() => <ArrowUpDown size={14} />}
          onValueChange={(id) => table.setSorting(id ? [{ id, desc: false }] : [])}
        >
          <option value="">場內順序</option>
          {table.getAllLeafColumns().map((col) => (
            <option key={col.id} value={col.id}>
              {String(col.columnDef.header)}
            </option>
          ))}
        </Selector>
        {sort && (
          <button
            type="button"
            aria-label={sort.desc ? "改為遞增" : "改為遞減"}
            className="stream-direction"
            data-desc={sort.desc}
            onClick={() => table.setSorting([{ ...sort, desc: !sort.desc }])}
          >
            <ArrowDown size={15} />
          </button>
        )}
      </div>
      <div className="stream-state">
        {heading("status", "池況")}
        {heading("lots", "批次")}
      </div>
      {heading("count", "帳面尾數")}
      <div className="stream-water">
        {heading("temp", "水溫", "°C")}
        {heading("oxygen", "溶氧", "mg/L")}
      </div>
      {heading("latestAt", "最近作業")}
    </div>
  );
}

// Return to the previous list position when switching views. A newly selected
// pond on the map takes priority. Search and sort changes start at the first hit.
function usePondWindow(site: string, code: string, order: string) {
  const ref = useRef<HTMLDivElement>(null);
  const saved = useWorkspaceRef<{ code: string; order: string; top: number } | null>(
    "pond-list/" + site,
    null,
  );
  useLayoutEffect(() => {
    const viewport = ref.current;
    if (!viewport) return;
    if (saved.current?.code === code) {
      viewport.scrollTop = saved.current.order === order ? saved.current.top : 0;
    } else {
      const row = viewport.querySelector('[aria-current="true"]')?.getBoundingClientRect();
      const bounds = viewport.getBoundingClientRect();
      if (row && (row.bottom > bounds.bottom || row.top < bounds.top)) {
        viewport.scrollTop += row.top - bounds.top - (bounds.height - row.height) / 2;
      } else if (!row) viewport.scrollTop = 0;
    }
    return () => {
      saved.current = { code, order, top: viewport.scrollTop };
    };
  }, [saved, code, order]);
  return ref;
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
  const { board, selected, site } = useApp();
  const [sorting, setSorting] = useWorkspaceState<SortingState>("pondSorting", []);
  const columns = useMemo(() => {
    const batches = new Map(board.batches.map((batch) => [batch.id, batch.name]));
    return [
      helper.accessor("code", { sortingFn: "alphanumeric", header: "池號" }),
      helper.accessor("zone", { header: "區域" }),
      helper.accessor((p) => statusLabel(p.pendingInventory, p.status), {
        id: "status",
        header: "池況",
      }),
      helper.accessor((p) => p.holdings.map((h) => batches.get(h.batchId)).join("、"), {
        id: "lots",
        header: "批次",
      }),
      helper.accessor(balance, { id: "count", header: "帳面尾數" }),
      helper.accessor((p) => p.water?.temperature, {
        id: "temp",
        sortUndefined: "last",
        header: "水溫 °C",
      }),
      helper.accessor((p) => p.water?.oxygen, {
        id: "oxygen",
        sortUndefined: "last",
        header: "溶氧 mg/L",
      }),
      helper.accessor("latestAt", { sortUndefined: "last", header: "最近作業" }),
    ];
  }, [board.batches]);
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
  const order = [sorting[0]?.id, sorting[0]?.desc, rows.length, rows[0]?.id].join("/");
  const viewport = usePondWindow(site, selected.code, order);
  return (
    <>
      {children(rows[0]?.id)}
      <div className="pond-directory" data-order={sorting[0]?.id}>
        <DirectoryHead table={table} />
        <div
          ref={viewport}
          className="pond-stream"
          data-scroll-restoration-id={"pond-list-" + site}
        >
          <ScrollStart />
          {rows.length ? (
            <ul aria-label="池位">
              {rows.map((row) => (
                <PondRow
                  key={row.id}
                  pond={row.original}
                  state={row.getValue("status")}
                  lots={row.getValue("lots")}
                  count={row.getValue("count")}
                  selected={selected.code === row.id}
                  pick={pick}
                />
              ))}
            </ul>
          ) : (
            <Empty title="找不到符合的池位" detail="可改用池號、家系或區域搜尋。" />
          )}
          <ScrollEdge />
        </div>
      </div>
    </>
  );
}
