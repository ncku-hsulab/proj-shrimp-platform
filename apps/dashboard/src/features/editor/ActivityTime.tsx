import { TimeField } from "@/components/TimeField";
import { useId } from "react";
import { localInput, localSecond, timestamp } from "@/lib/time";

// Only changes to occupancy or stock are constrained by later pond activity.
// Past observations retain the time entered on the paper or source record.
export function ActivityTime({
  value,
  latestAt,
  change,
}: {
  value: string;
  latestAt?: string;
  change: (next: string) => void;
}) {
  const hint = useId();
  const earliest = latestAt ? localSecond(new Date(latestAt)) : undefined;
  const stale = !!(latestAt && value && Date.parse(timestamp(value)) < Date.parse(latestAt));
  const seconds = value.length > 16 || (!!earliest && !earliest.endsWith(":00"));
  const now = seconds ? localSecond : localInput;
  return (
    <div className="span">
      <TimeField
        inline
        title="實際發生時間"
        value={value}
        min={earliest}
        seconds={seconds}
        invalidHint={stale ? hint : undefined}
        onChange={change}
      />
      {stale && earliest && (
        <div className="warning time-order">
          <output id={hint}>本池最近作業在 {earliest.replace("T", " ")}。這筆作業不能更早。</output>
          <button type="button" className="inline-link" onClick={() => change(now())}>
            使用現在時間
          </button>
        </div>
      )}
    </div>
  );
}
