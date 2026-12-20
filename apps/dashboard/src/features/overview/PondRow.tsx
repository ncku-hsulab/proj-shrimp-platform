import { PondCode } from "@/components/PondCode";
import type { KeyboardEvent } from "react";
import { ChevronRight } from "lucide-react";
import type { Pond } from "@/api/types";
import { pondLayout } from "@/features/map/geometry";
import { fmt } from "@/lib/farm";
import { formatTime } from "@/lib/time";

// Reuse the outline from the site plan. The fill identifies an occupied pond,
// never a measured water level.
const longTanks = new Set(
  Object.entries(pondLayout).flatMap(([site, slots]) =>
    slots.filter((s) => s.width > s.height).map((s) => site + "/" + s.code),
  ),
);
function Tank({ pond }: { pond: Pond }) {
  const long = longTanks.has(pond.site + "/" + pond.code);
  const stocked = pond.status === "active" || pond.status === "holding";
  return (
    <svg
      aria-hidden="true"
      className="stream-tank"
      viewBox="0 0 40 40"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {long ? (
        <>
          <path d="M2 15v10l25 8 11-8V15" className="tank-wall" />
          <path d="m2 15 11-8 25 8-11 8Z" className="tank-rim" />
          {stocked && <path d="m7 16 6-4 20 6-6 4Z" className="tank-water" />}
        </>
      ) : (
        <>
          <path d="M4 14v11a16 8 0 0 0 32 0V14" className="tank-wall" />
          <ellipse cx="20" cy="14" rx="16" ry="8" className="tank-rim" />
          {stocked && <ellipse cx="20" cy="16" rx="13.2" ry="5.1" className="tank-water" />}
        </>
      )}
      {stocked && <path d="M12 16c3-3 6 2 10 0m1-2 3 .4" className="tank-ripple" />}
      {pond.status === "disabled" && <path d="M6 33 34 6" strokeWidth="2" />}
    </svg>
  );
}

function move(event: KeyboardEvent<HTMLButtonElement>) {
  if (event.metaKey || event.altKey || event.ctrlKey) return;
  const row = event.currentTarget.closest("li");
  if (!row) return;
  let target: Element | undefined | null;
  switch (event.key) {
    case "Home":
      target = row.parentElement?.firstElementChild;
      break;
    case "End":
      target = row.parentElement?.lastElementChild;
      break;
    case "ArrowDown":
      target = row.nextElementSibling;
      break;
    case "ArrowUp":
      target = row.previousElementSibling;
      break;
    default:
      return;
  }
  event.preventDefault();
  target?.querySelector("button")?.focus();
}

export function PondRow({
  pond,
  state,
  lots,
  count,
  selected,
  pick,
}: {
  pond: Pond;
  state: string;
  lots: string;
  count: number;
  selected: boolean;
  pick: (code: string) => void;
}) {
  const latest = pond.latestAt && formatTime(pond.latestAt);
  const attention = pond.attention;

  const total = pond.cycleId ? fmt(count) : "—";
  const temp = fmt(pond.water?.temperature);
  const oxygen = fmt(pond.water?.oxygen);

  return (
    <li>
      <button
        className="stream-pond"
        type="button"
        data-status={pond.status}
        data-vacant={!pond.cycleId || undefined}
        aria-current={selected || undefined}
        onClick={() => pick(pond.code)}
        onKeyDown={move}
      >
        <span className="stream-identity">
          <Tank pond={pond} />
          <span className="stream-code">
            <strong>
              <PondCode code={pond.code} />
            </strong>
            <small>{pond.zone}</small>
          </span>
        </span>
        <span className="stream-state">
          <span>
            {state}
            {attention && <em>待追蹤</em>}
          </span>
          {lots && (
            <small title={lots}>
              <span className="sr-only">批次 </span>
              {lots}
            </small>
          )}
        </span>
        <span className="stream-count">
          <span className="sr-only">帳面尾數 </span>
          {total}
          {pond.cycleId && <small>尾</small>}
        </span>
        <span className="stream-water">
          <span className="stream-temp" data-missing={temp === "—" || undefined}>
            <span className="sr-only">水溫 °C </span>
            {temp}
            {temp !== "—" && <small aria-hidden>°C</small>}
          </span>
          <span className="stream-oxygen" data-missing={oxygen === "—" || undefined}>
            <span className="sr-only">溶氧 mg/L </span>
            {oxygen}
            {oxygen !== "—" && <small aria-hidden>mg/L</small>}
          </span>
        </span>
        <span className="stream-latestAt">
          <span className="sr-only">最近作業 </span>
          {latest ? (
            <time dateTime={pond.latestAt}>
              {latest.slice(6)}
              <small>{latest.slice(0, 5)}</small>
            </time>
          ) : (
            "—"
          )}
        </span>
        <ChevronRight className="stream-open" size={15} aria-hidden />
      </button>
    </li>
  );
}
