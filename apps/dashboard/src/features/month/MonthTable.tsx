import { Fragment, useMemo } from "react";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ExpandedState,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, ArrowUpRight, ChevronDown } from "lucide-react";
import type { MonthRow } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { useJump } from "@/hooks/useJump";
import { fmt, sexNames } from "@/lib/farm";
import { FcrValues } from "@/features/reports/FcrBasis";
import { names, sampleBatch, statuses, type View } from "./summary";

type Column = ColumnDef<MonthRow>;
type Numeric = {
  [K in keyof MonthRow]-?: NonNullable<MonthRow[K]> extends number ? K : never;
}[keyof MonthRow];
function quantity(key: Numeric, label: string, decimals = 0): Column {
  return { accessorKey: key, header: label, cell: (c) => fmt(c.row.original[key], decimals) };
}

const movements: Column[] = [
  quantity("openingCount", "月初"),
  quantity("stocked", "新放養"),
  quantity("movedIn", "場內移入"),
  quantity("movedOut", "場內移出"),
  quantity("received", "跨場實收"),
  quantity("sent", "跨場寄出"),
  quantity("lost", "減損"),
  quantity("retired", "種蝦移除"),
  quantity("harvested", "收成"),
  quantity("closingCount", "期末帳列"),
];

function growth(batches: Map<string, string>): Column[] {
  return [
    {
      accessorKey: "offeredG",
      header: "實投 g",
      cell: ({ row: { original: r } }) => (
        <>
          {fmt(r.offeredG, 3)}
          {r.feedReason && <small>{r.feedReason}</small>}
        </>
      ),
    },
    {
      accessorKey: "feedDays",
      header: "投料日／在養日",
      cell: ({ row: { original: r } }) => (
        <>
          {r.feedDays} / {r.activeDays}
          {r.missingFeedDays > 0 && <small className="month-gap">缺 {r.missingFeedDays} 天</small>}
        </>
      ),
    },
    {
      accessorKey: "latestWeightG",
      header: "最近均重 g／尾",
      cell: ({ row: { original: r } }) => (
        <div className="month-sample">
          {fmt(r.latestWeightG, 3)}
          {r.latestSample && (
            <small>
              {r.latestSample.date}
              <br />
              {sampleBatch(r, batches)} · {sexNames[r.latestSample.sex]}
            </small>
          )}
        </div>
      ),
    },
    quantity("latestAdg", "日增重 g／日", 3),
    {
      accessorKey: "estimatedCount",
      header: "推估尾數",
      cell: ({ row: { original: r } }) => (
        <>
          {fmt(r.estimatedCount)}
          {r.estimateDate && <small>{r.estimateDate}</small>}
        </>
      ),
    },
    {
      accessorKey: "fcr",
      header: "飼料轉換率 FCR",
      cell: ({ row }) => {
        const r = row.original;
        const expanded = row.getCanExpand() && row.getIsExpanded();
        return (
          <div className="month-fcr">
            {fmt(r.fcr, 3)}
            {row.getCanExpand() && (
              <button
                type="button"
                className="inline-link month-check"
                aria-expanded={expanded}
                aria-controls={expanded ? "fcr-" + row.id : undefined}
                aria-label={
                  r.pond +
                  " " +
                  r.cycle.openedAt.slice(0, 16).replace("T", " ") +
                  " 開養 · 核對 FCR"
                }
                onClick={row.getToggleExpandedHandler()}
              >
                核對 <ChevronDown size={13} aria-hidden="true" />
              </button>
            )}
            {r.fcrReason && !expanded && <small>{r.fcrReason}</small>}
            {!r.fcrReason && r.fcrStart && r.fcrEnd && (
              <small>
                {r.fcrStart.slice(5)} 次日起至 {r.fcrEnd.slice(5)}
              </small>
            )}
            {r.fcrMissingDays > 0 && (
              <small className="month-gap">區間缺 {r.fcrMissingDays} 天</small>
            )}
          </div>
        );
      },
    },
  ];
}

function coverage(batches: Map<string, string>): Column[] {
  return [
    { accessorKey: "zone", header: "區域" },
    {
      id: "batch",
      header: "批次",
      accessorFn: (r) => names(r, batches),
      cell: (c) => <div className="month-lots">{c.getValue<string>() || "—"}</div>,
    },
    quantity("waterCount", "水質筆數"),
    quantity("sensorWaterCount", "其中感測"),
    quantity("sampleDays", "秤重日"),
    quantity("stoppedDays", "停餌日"),
    quantity("missingFeedDays", "缺投料日"),
    quantity("missingOffers", "未填實投項"),
  ];
}

type Props = { rows: MonthRow[]; month: string; view: View; batches: Map<string, string> };
export function MonthTable({ rows, month, view, batches }: Props) {
  const { site, board } = useApp();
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
  const columns = useMemo<Column[]>(
    () => [
      { accessorKey: "pond", header: "池位與池期", sortingFn: "alphanumeric" },
      ...(view === "growth" ? growth(batches) : view === "stock" ? movements : coverage(batches)),
    ],
    [batches, view],
  );

  // TanStack Table provides reactive row models read during render.
  // oxlint-disable-next-line react/incompatible-library
  const table = useReactTable({
    columns,
    data: rows,
    getRowId: (r) => r.cycle.id,
    getRowCanExpand: (row) => view === "growth" && !!row.original.fcrBasis,
    state: { sorting, expanded },
    onSortingChange: setSorting,
    onExpandedChange: setExpanded,
    autoResetExpanded: false,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    defaultColumn: { sortUndefined: "last" },
    enableMultiSort: false,
  });
  return (
    <div
      className="scroll-table month-scroll"
      data-scroll-restoration-id={"month-table-" + site + "-" + month + "-" + view}
    >
      <table className={"month-table month-" + view}>
        <caption className="sr-only">{month} 各池期月結</caption>
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((h) => {
                const sort = h.column.getIsSorted();
                const Icon = sort === "asc" ? ArrowUp : sort === "desc" ? ArrowDown : ArrowUpDown;
                return (
                  <th
                    scope="col"
                    key={h.id}
                    aria-sort={
                      sort === "asc" ? "ascending" : sort === "desc" ? "descending" : "none"
                    }
                  >
                    <button type="button" onClick={h.column.getToggleSortingHandler()}>
                      {flexRender(h.column.columnDef.header, h.getContext())}
                      <Icon size={13} aria-hidden="true" />
                    </button>
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => {
            const r = row.original;
            const p = ponds.get(r.pond);
            const opened = r.cycle.openedAt.slice(0, 16).replace("T", " ");
            const closed = r.cycle.closedAt?.slice(0, 16).replace("T", " ");
            return (
              <Fragment key={row.id}>
                <tr>
                  {row.getVisibleCells().map((cell) =>
                    cell.column.id === "pond" ? (
                      <th key={cell.id} scope="row">
                        <div>
                          <button
                            type="button"
                            className="inline-link"
                            disabled={!p}
                            aria-label={r.pond + " " + opened + " 開養的池期報表"}
                            onClick={() => {
                              if (p) jump.report(p, r.cycle.id, month);
                            }}
                          >
                            {r.pond}
                            <ArrowUpRight size={14} aria-hidden="true" />
                          </button>
                          <span className={"chip " + r.status}>{statuses[r.status]}</span>
                        </div>
                        <small title={opened + (closed ? " 至 " + closed : " 開養")}>
                          {r.cycle.openedAt.slice(0, 10)}
                          {closed ? " 至 " + closed.slice(5, 10) : " 開養"}
                        </small>
                      </th>
                    ) : (
                      <td key={cell.id}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ),
                  )}
                </tr>
                {row.getCanExpand() && row.getIsExpanded() && (
                  <tr className="month-detail">
                    <td colSpan={row.getVisibleCells().length}>
                      <div id={"fcr-" + row.id} className="month-detail-inner">
                        <FcrValues metrics={{ ...r, month }} />
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
