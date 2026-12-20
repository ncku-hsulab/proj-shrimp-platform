import { CalendarDays } from "lucide-react";
import { useId, useState, useRef, useLayoutEffect } from "react";
import { Segments } from "../Segments";
import { PickerLayer } from "./PickerLayer";
import { CalendarPanel } from "./CalendarPanel";
import { displayDate } from "./calendar";
import "./date-range.css";

type Period = { start: string; end: string };
type Props = { value: Period; bounds: Period; onChange: (range: Period) => void };

export function DateRangePicker({ value, bounds, onChange }: Props) {
  const [open, show] = useState(false);
  const [draft, set] = useState(value);
  const [edge, choose] = useState<keyof Period>("start");
  const group = useId();
  const controls = useRef<HTMLDivElement>(null);
  const advance = useRef(false);
  useLayoutEffect(() => {
    if (!advance.current) return;
    advance.current = false;
    controls.current?.parentElement
      ?.querySelector<HTMLElement>("[data-picker-focus]")
      ?.focus({ preventScroll: true });
  }, [edge]);
  return (
    <PickerLayer
      kind="calendar"
      open={open}
      label="選擇日期區間"
      change={(next) => {
        if (next) {
          set(value);
          choose("start");
        }
        show(next);
      }}
      trigger={
        <button
          type="button"
          className="date-range"
          aria-label={"圖表期間 " + value.start + " 至 " + value.end}
        >
          <CalendarDays size={16} aria-hidden />
          <span className="date-long">
            {displayDate(value.start).replaceAll(" ", "")} 至{" "}
            {displayDate(value.end).replaceAll(" ", "")}
          </span>
          <span className="date-short">
            {value.start.replaceAll("-", "/")} 至 {value.end.replaceAll("-", "/")}
          </span>
        </button>
      }
    >
      <div ref={controls} className="range-ends">
        <Segments
          name="編輯日期"
          group={group}
          value={edge}
          choose={choose}
          items={[
            { value: "start", label: "起日 " + draft.start.replaceAll("-", "/") },
            { value: "end", label: "迄日 " + draft.end.replaceAll("-", "/") },
          ]}
        />
      </div>
      <CalendarPanel
        key={edge}
        kind="date"
        value={draft[edge]}
        first=""
        clearable={false}
        min={edge === "start" ? bounds.start : draft.start}
        max={bounds.end}
        choose={(date) => {
          if (edge === "start") {
            set({ start: date, end: date > draft.end ? date : draft.end });
            advance.current = true;
            choose("end");
          } else {
            onChange({ ...draft, end: date });
            show(false);
          }
        }}
      />
      <div className="range-confirm">
        <button type="button" onClick={() => show(false)}>
          取消
        </button>
        <button
          type="button"
          onClick={() => {
            onChange(draft);
            show(false);
          }}
        >
          套用區間
        </button>
      </div>
    </PickerLayer>
  );
}
