import type { Event } from "@/api/types";
import { waterKinds } from "@/lib/farm";
import { describeRow } from "./draft";
import type { DayReference } from "./references";
import type { RoundLookups } from "./useRoundReferences";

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

// Both the entry and review steps report progress and recovery here.
export function ReferenceStatus({ state }: { state: RoundLookups["status"] }) {
  if (!state) return null;
  return (
    <div className="fine rounds-check-status" aria-live="polite">
      {!state.validDate ? (
        "請選擇有效的巡池日期。"
      ) : state.stale || state.failed ? (
        <>
          {state.stale ? "池況已有更新，請重新核對。" : "未取得當天的紀錄，草稿會保留。"}
          <button
            type="button"
            className="inline-link"
            disabled={state.fetching}
            onClick={() => void state.retry()}
          >
            重新核對
          </button>
        </>
      ) : (
        <output>核對當日紀錄中…</output>
      )}
    </div>
  );
}
