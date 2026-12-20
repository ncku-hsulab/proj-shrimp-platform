import { PondCode } from "@/components/PondCode";
import "./event-line.css";
import { ChevronRight } from "lucide-react";
import type { Event } from "@/api/types";
import { useApp } from "@/app/context";
import { kinds } from "@/lib/farm";
import { formatTime } from "@/lib/time";

export function EventLine({ event, compact = false }: { event: Event; compact?: boolean }) {
  const { inspect } = useApp();
  return (
    <button
      className={"event-line" + (compact ? " compact" : "")}
      type="button"
      onClick={() => inspect(event)}
    >
      <span className="chip">{kinds[event.kind]}</span>
      <span className="event-label">
        {!compact && (
          <b>
            <PondCode code={event.pond} />　
          </b>
        )}
        {event.summary}
        <time className="fine">{formatTime(event.at)}</time>
      </span>
      <ChevronRight size={15} className="muted" />
    </button>
  );
}
