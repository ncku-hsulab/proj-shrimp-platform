import { PondCode } from "@/components/PondCode";
import { flexRender, type Row } from "@tanstack/react-table";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { MonthRow } from "@/api/types";
import { FcrValues } from "@/features/reports/FcrBasis";
import { statuses } from "./summary";

function CheckRow({ row, month }: { row: Row<MonthRow>; month: string }) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {row.getIsExpanded() && (
        <motion.tr
          key={row.id}
          className="month-detail"
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0 : 0.23 }}
        >
          <td colSpan={row.getVisibleCells().length}>
            <motion.div
              id={"fcr-" + row.id}
              className="month-detail-inner"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.23, ease: [0.21, 0.8, 0.24, 1] }}
            >
              <FcrValues metrics={{ ...row.original, month }} />
            </motion.div>
          </td>
        </motion.tr>
      )}
    </AnimatePresence>
  );
}

type Props = { row: Row<MonthRow>; month: string; open?: () => void };
export function MonthEntry({ row, month, open }: Props) {
  const r = row.original;
  const opened = r.cycle.openedAt.slice(0, 16).replace("T", " ");
  const closed = r.cycle.closedAt?.slice(0, 16).replace("T", " ");
  return (
    <>
      <tr
        data-openable={!!open || undefined}
        data-checked={(row.getCanExpand() && row.getIsExpanded()) || undefined}
        onClick={(e) => {
          if (e.target instanceof Element && e.target.closest("button")) return;
          if (window.getSelection()?.isCollapsed !== false) open?.();
        }}
      >
        {row.getVisibleCells().map((cell) =>
          cell.column.id === "pond" ? (
            <th key={cell.id} scope="row">
              <button
                type="button"
                className="month-pond"
                disabled={!open}
                title={opened + (closed ? " 至 " + closed : " 開養")}
                aria-label={r.pond + " " + opened + " 開養的池期報表 · " + statuses[r.status]}
                onClick={open}
              >
                <span>
                  <PondCode code={r.pond} />
                </span>
                <span className="month-state" data-status={r.status}>
                  {statuses[r.status]}
                </span>
                <small>
                  {r.cycle.openedAt.slice(0, 10)}
                  {closed ? (
                    <span> 至 {closed.slice(5, 10)}</span>
                  ) : (
                    <span className="month-opened"> 開養</span>
                  )}
                </small>
              </button>
            </th>
          ) : (
            <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
          ),
        )}
      </tr>
      {row.getCanExpand() && <CheckRow row={row} month={month} />}
    </>
  );
}
