import type { Event } from "@/api/types";
import { waterKinds } from "@/lib/farm";
import { describeRow } from "./draft";
import type { DayReference } from "./references";

type Props = {
  existing: DayReference;
  inspect: (event: Event) => void;
};

// The full viewer applies the existing manual-only correction rules and
// keeps the original record, attachment and supersession chain intact.
export function ExistingEntries({ existing, inspect }: Props) {
  return (
    <div className="rounds-originals">
      {existing.entries.map((e) => {
        const water = e.data.observation?.water;
        const label = water ? waterKinds[water.kind] : "日料";
        const description = "round-original-" + e.id;
        const sensor = e.source === "sensor";
        return (
          <div key={e.id}>
            <span id={description}>
              <time dateTime={e.at}>{e.at.slice(11, 19)}</time>
              {label} · {sensor ? "感測器" : e.actor} · {water ? describeRow(water) : e.summary}
            </span>
            <button
              type="button"
              className="inline-link"
              aria-describedby={description}
              onClick={() => inspect(e)}
            >
              {sensor ? "檢視感測紀錄" : "檢視與更正"}
            </button>
          </div>
        );
      })}
      {existing.olderSensors > 0 && (
        <p className="fine">
          另有 {existing.olderSensors} 筆同類感測紀錄。這裡顯示最新一筆，完整讀值請見作業紀錄。
        </p>
      )}
    </div>
  );
}
