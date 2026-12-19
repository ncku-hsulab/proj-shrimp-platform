import { ChevronRight } from "lucide-react";
import type { Metrics } from "@/api/types";
import { fmt } from "@/lib/farm";
import "./FcrBasis.css";

type Values = Pick<Metrics, "month" | "fcr" | "fcrBasis" | "fcrReason" | "fcrStart" | "fcrEnd">;
type Props = { metrics: Values };

function measurement(value?: number) {
  return value === undefined ? "未填" : fmt(value, 3);
}

function priorMonth(month: string) {
  const [year, index] = month.split("-").map(Number);
  return new Date(Date.UTC(year, index - 2, 1)).toISOString().slice(0, 7);
}

function Comparison({ metrics: { month, fcrBasis: basis } }: Props) {
  if (!basis) return null;
  const { previous: a, current: b } = basis;
  const rows = [
    ["末次秤重日", a.lastWeightDate, b.lastWeightDate],
    ["月均重 g／尾", measurement(a.meanWeightG), measurement(b.meanWeightG)],
    ["尾數推估日", a.estimateDate, b.estimateDate],
    ["推估尾數", measurement(a.estimatedCount), measurement(b.estimatedCount)],
    ["生物量 g", fmt(a.biomassG, 3), fmt(b.biomassG, 3)],
  ];
  return (
    <dl className="fcr-compare">
      <div>
        <dt>全池估值</dt>
        <dd>前月 {priorMonth(month)}</dd>
        <dd>本月 {month}</dd>
      </div>
      {rows.map(([label, previous, current]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            <span className="sr-only">前月 </span>
            {previous ?? "未填"}
          </dd>
          <dd>
            <span className="sr-only">本月 </span>
            {current ?? "未填"}
          </dd>
        </div>
      ))}
    </dl>
  );
}

// Both the pond report and the site table use the server's whole-pond basis.
// The latest sample may belong to just one batch or sex, so it is not a substitute.
export function FcrValues({ metrics }: Props) {
  const { fcrBasis: basis, fcr, fcrReason, fcrStart, fcrEnd } = metrics;
  return (
    <div className="fcr-values">
      {fcrReason && <p className="fcr-reason">無法計算 FCR · {fcrReason}</p>}
      {basis && (
        <>
          <div className="fcr-columns">
            <Comparison metrics={metrics} />
            <div className="fcr-window">
              <h4>投料區間</h4>
              {fcrStart && fcrEnd ? (
                <>
                  <p>
                    {fcrStart} 次日起至 {fcrEnd}（含）
                  </p>
                  <dl>
                    <div>
                      <dt>投料紀錄</dt>
                      <dd>
                        完整 {basis.completeDays} 天 ·{" "}
                        <span className={basis.incompleteDays ? "fcr-gap" : undefined}>
                          缺漏 {basis.incompleteDays} 天
                        </span>
                      </dd>
                    </div>
                    <div>
                      <dt>已知實投 g</dt>
                      <dd>{measurement(basis.offeredG)}</dd>
                    </div>
                    <div>
                      <dt>推估增重 g</dt>
                      <dd>{fmt(basis.gainG, 3)}</dd>
                    </div>
                    <div>
                      <dt>飼料轉換率 FCR</dt>
                      <dd>{fmt(fcr, 3)}</dd>
                    </div>
                  </dl>
                </>
              ) : (
                <p>前後月均須有有效的全池秤重日，才能界定投料區間。</p>
              )}
            </div>
          </div>
          <p className="fcr-method">
            生物量為可比的全池月均重乘以推估尾數。FCR 為區間已知實投重量除以兩月生物量的增加量。
            {fcrStart && fcrEnd && "明確停餌算完整紀錄。"}
            {basis.incompleteDays > 0 && "缺漏日包含部分未填的實投量，缺值不補零。"}
          </p>
        </>
      )}
    </div>
  );
}

export function FcrBasis({ metrics }: Props) {
  if (!metrics.month || (!metrics.fcrBasis && !metrics.fcrReason)) return null;
  return (
    <details className="fcr-basis" key={metrics.month}>
      <summary>
        <ChevronRight size={16} aria-hidden="true" />
        核對 FCR 計算依據
      </summary>
      <FcrValues metrics={metrics} />
    </details>
  );
}
