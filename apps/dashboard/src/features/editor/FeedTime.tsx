import { TimeField } from "@/components/TimeField";
import { today } from "@/lib/time";

export function FeedTime({
  day,
  allowOvernight,
  value,
  change,
}: {
  day: string;
  allowOvernight: boolean;
  value: string;
  change: (v: string) => void;
}) {
  const overnight = new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10);
  const date = value.slice(0, 10) || day;
  const time = value.slice(11);
  return (
    <>
      <TimeField
        title="實際投餵時間"
        className="span"
        name="feedTime"
        fixedDay={date}
        value={time}
        onChange={(v) => change(date + "T" + v)}
      />
      {allowOvernight && overnight <= today() && (
        <label className="choice span">
          <input
            type="checkbox"
            checked={date === overnight}
            onChange={(e) => change((e.target.checked ? overnight : day) + "T" + time)}
          />
          跨夜投餵，實際時間在次日（{overnight}）
        </label>
      )}
    </>
  );
}
