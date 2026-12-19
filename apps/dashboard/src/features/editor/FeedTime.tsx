import { Field } from "@ui";
import { today, localInput } from "@/lib/time";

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
      <Field label={"實際投餵時間（台北） · " + date} required className="span">
        <input
          type="time"
          name="feedTime"
          required
          value={time}
          max={date === today() ? localInput().slice(11) : undefined}
          onChange={(e) => change(date + "T" + e.target.value)}
        />
      </Field>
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
