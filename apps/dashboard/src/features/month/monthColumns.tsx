import { shortFcrReason } from "./fcrReason";
import type { ColumnDef } from "@tanstack/react-table";
import { ChevronDown } from "lucide-react";
import type { MonthRow } from "@/api/types";
import { fmt, sexNames } from "@/lib/farm";
import { names, sampleBatch, type View } from "./summary";

type Column = ColumnDef<MonthRow>;
type Numeric = {
  [K in keyof MonthRow]-?: NonNullable<MonthRow[K]> extends number ? K : never;
}[keyof MonthRow];
function quantity(key: Numeric, label: string, decimals = 0, size = 91): Column {
  return {
    accessorKey: key,
    header: label,
    size,
    cell: (c) => {
      const value = c.row.original[key];
      return (
        <span className={value === 0 && decimals === 0 ? "zero" : undefined}>
          {fmt(value, decimals)}
        </span>
      );
    },
  };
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
      size: 114,
      header: "實投 g",
      cell: ({ row: { original: r } }) => (
        <>
          {fmt(r.offeredG, 3)}
          {r.feedReason && (
            <small title={r.feedReason}>
              {r.offeredG == null && r.activeDays > 0 && !r.missingOffers && !r.otherUnits
                ? "尚未登記"
                : r.feedReason}
            </small>
          )}
        </>
      ),
    },
    {
      accessorKey: "feedDays",
      size: 140,
      header: "投料日／在養日",
      cell: ({ row: { original: r } }) => (
        <>
          <div className="month-feeding">
            <span>
              {r.feedDays} / {r.activeDays}
            </span>
            {r.missingFeedDays > 0 && (
              <small className="month-gap">缺 {r.missingFeedDays} 天</small>
            )}
            {r.activeDays > 0 && (
              <i aria-hidden="true">
                <span style={{ transform: `scaleX(${r.feedDays / r.activeDays})` }} />
              </i>
            )}
          </div>
        </>
      ),
    },
    {
      accessorKey: "latestWeightG",
      size: 148,
      header: "最近均重 g／尾",
      cell: ({ row: { original: r } }) => (
        <div className="month-sample">
          {fmt(r.latestWeightG, 3)}
          {r.latestSample && (
            <small className="month-sample-id">
              <time dateTime={r.latestSample.date}>
                {r.latestSample.date.slice(5).replace("-", "/")}
              </time>
              {" · "}
              {sampleBatch(r, batches)} · {sexNames[r.latestSample.sex]}
            </small>
          )}
        </div>
      ),
    },
    quantity("latestAdg", "日增重 g／日", 3, 115),
    {
      accessorKey: "estimatedCount",
      size: 105,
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
      size: 141,
      header: "飼料轉換率 FCR",
      cell: ({ row }) => {
        const r = row.original;
        const expanded = row.getCanExpand() && row.getIsExpanded();
        return (
          <div className="month-fcr">
            {row.getCanExpand() ? (
              <button
                type="button"
                className="month-check"
                title={r.fcrReason || "核對 FCR"}
                aria-expanded={expanded}
                aria-controls={expanded ? "fcr-" + row.id : undefined}
                aria-label={
                  r.pond +
                  " " +
                  r.cycle.openedAt.slice(0, 16).replace("T", " ") +
                  " 開養 · 核對 FCR · " +
                  (r.fcrReason || fmt(r.fcr, 3))
                }
                onClick={row.getToggleExpandedHandler()}
              >
                {r.fcr === undefined ? <span>{shortFcrReason(r.fcrReason)}</span> : fmt(r.fcr, 3)}
                <ChevronDown size={14} aria-hidden="true" />
              </button>
            ) : (
              <>
                {fmt(r.fcr, 3)}
                {r.fcrReason && <small>{r.fcrReason}</small>}
              </>
            )}
            {!r.fcrReason && r.fcrStart && r.fcrEnd && (
              <small>
                <span>{r.fcrStart.slice(5)} 次日</span> <span>至 {r.fcrEnd.slice(5)}</span>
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
    { accessorKey: "zone", header: "區域", size: 100 },
    {
      id: "batch",
      size: 148,
      header: "批次",
      accessorFn: (r) => names(r, batches),
      cell: (c) => <div className="month-lots">{c.getValue<string>() || "—"}</div>,
    },
    quantity("waterCount", "水質筆數"),
    quantity("sensorWaterCount", "其中感測"),
    quantity("sampleDays", "秤重日"),
    quantity("stoppedDays", "停餌日"),
    quantity("missingFeedDays", "缺投料日"),
    quantity("missingOffers", "未填實投項", 0, 110),
  ];
}

export function monthColumns(view: View, batches: Map<string, string>): Column[] {
  return [
    { accessorKey: "pond", header: "池位與池期", size: 135, sortingFn: "alphanumeric" },
    ...(view === "growth" ? growth(batches) : view === "stock" ? movements : coverage(batches)),
  ];
}
