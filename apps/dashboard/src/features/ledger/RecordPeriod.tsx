import { Segments, shiftDay } from "@ui";
import type { EventFilter } from "@/api/client";
import { today } from "@/lib/time";

const periods = [
  { value: "all", label: "全部", days: 0 },
  { value: "day", label: "今天", days: 1 },
  { value: "week", label: "近 7 天", days: 7 },
  { value: "month", label: "近 30 天", days: 30 },
] as const;

function range(days: number, end: string) {
  return days ? { from: shiftDay(end, 1 - days), to: end } : { from: undefined, to: undefined };
}

// Derive the tab from the actual query. Dates entered by hand stay exact,
// even when returning to yesterday's view after midnight.
export function matchingPeriod(filter: EventFilter, end: string) {
  return periods.find(({ days }) => {
    const { from, to } = range(days, end);
    return from === filter.from && to === filter.to;
  });
}

export function RecordPeriod({
  filter,
  update,
}: {
  filter: EventFilter;
  update: (next: EventFilter) => void;
}) {
  const end = today();
  const active = matchingPeriod(filter, end);
  return (
    <Segments
      name="紀錄期間"
      indicator="capsule"
      items={periods}
      value={active?.value ?? "custom"}
      choose={(value) => {
        const preset = periods.find((p) => p.value === value);
        if (preset) update(range(preset.days, end));
      }}
    />
  );
}
