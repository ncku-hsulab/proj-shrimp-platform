import { SquishSwitch, shiftDay } from "@ui";
import { TimeField } from "@/components/TimeField";
import { today, shortDate } from "@/lib/time";

export function FeedTime({
  day,
  workDay,
  allowOvernight,
  value,
  change,
  setDay,
}: {
  day?: string;
  workDay: string;
  allowOvernight: boolean;
  value: string;
  change: (v: string) => void;
  setDay: (v: string) => void;
}) {
  const actual = value.slice(0, 10);
  const time = value.slice(11);
  const assigned = day || workDay || actual;
  const overnight = assigned !== actual;
  const next = day ? shiftDay(day, 1) : actual;
  const prior = day || shiftDay(actual, -1);
  // Calendar entry fixes the work day. Ordinary entry fixes the timestamp.
  // A different work day must always be an explicit choice.
  return (
    <div className="feed-at span">
      <TimeField
        inline
        title="實際投餵時間"
        name="feedTime"
        fixedDay={day ? actual : undefined}
        value={day ? time : value}
        onChange={(v) => change(day ? actual + "T" + v : v)}
      />
      {allowOvernight && next <= today() && (
        <SquishSwitch
          className="shift-toggle"
          checked={overnight}
          aria-label={
            "跨夜投餵，計入 " + shortDate(prior) + " 作業日（" + prior.slice(0, 4) + " 年）"
          }
          onChange={(e) => {
            if (day) change((e.target.checked ? next : day) + "T" + time);
            else setDay(e.target.checked ? prior : "");
          }}
        >
          <span key={String(overnight)} className="shift-label">
            {overnight ? "計入 " + shortDate(assigned) : "跨夜投餵"}
          </span>
        </SquishSwitch>
      )}
    </div>
  );
}
