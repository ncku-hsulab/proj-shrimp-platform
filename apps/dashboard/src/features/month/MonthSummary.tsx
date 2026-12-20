import type { MonthRow } from "@/api/types";
import { fmt } from "@/lib/farm";
import { allPonds, type View } from "./summary";

function Reading({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <strong>{value}</strong> {unit}
      </dd>
    </div>
  );
}

function CountMeter({
  label,
  count,
  total,
  unit,
}: {
  label: string;
  count: number;
  total: number;
  unit: string;
}) {
  return (
    <div className="month-meter">
      <dt>{label}</dt>
      <dd>
        {total ? (
          <>
            {fmt(count)} / {fmt(total)} {unit}
          </>
        ) : (
          "—"
        )}
        {total > 0 && (
          <span aria-hidden="true">
            <i style={{ transform: `scaleX(${count / total})` }} />
          </span>
        )}
      </dd>
    </div>
  );
}

// These figures always describe the full report. Searching narrows only the
// detail below. Sum recorded days per cycle so short cycles get their true weight.
export function MonthSummary({ rows, view }: { rows: MonthRow[]; view: View }) {
  const totals = allPonds(rows);
  return (
    <dl className="month-stats" aria-label="全場統計" key={view}>
      <Reading label="全場池位" value={fmt(totals.ponds)} unit={"池 · " + rows.length + " 期"} />
      {view === "coverage" ? (
        <>
          <Reading label="水質紀錄" value={fmt(totals.water)} unit="筆" />
          <Reading
            label="其中感測"
            value={fmt(rows.reduce((sum, r) => sum + r.sensorWaterCount, 0))}
            unit="筆"
          />
          <CountMeter
            label="有秤重紀錄"
            count={rows.filter((r) => r.sampleDays > 0).length}
            total={rows.length}
            unit="期"
          />
        </>
      ) : (
        <>
          <Reading label="期末帳列" value={fmt(totals.closing)} unit="尾" />
          {view === "growth" ? (
            <>
              <Reading label="已知實投重量" value={fmt(totals.feed, 3)} unit="g" />
              <CountMeter
                label="累計投料日／在養日"
                count={rows.reduce((sum, r) => sum + r.feedDays, 0)}
                total={rows.reduce((sum, r) => sum + r.activeDays, 0)}
                unit="天"
              />
            </>
          ) : (
            <>
              <Reading label="間捕與收成" value={fmt(totals.harvested)} unit="尾" />
              <CountMeter
                label="本月已封存"
                count={totals.archived}
                total={rows.length}
                unit="期"
              />
            </>
          )}
        </>
      )}
    </dl>
  );
}
