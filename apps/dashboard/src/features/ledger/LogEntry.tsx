import { PondCode } from "@/components/PondCode";
import { memo, useId } from "react";
import { Pin, PinOff } from "lucide-react";
import { SpringCheck } from "@ui";
import type { Batch, Event } from "@/api/types";
import { kinds, sites } from "@/lib/farm";
import { formatTime, localInput, today } from "@/lib/time";
import { EntryIcon, Hit } from "./EntryText";
import { origin, matchContext } from "./ledger";

type EntryProps = {
  event: Event;
  batch?: Batch;
  start: number;
  size: number;
  search: string;
  checked: boolean;
  selecting: boolean;
  disabled: boolean;
  active: boolean;
  pinned: boolean;
  focus: (id: string) => void;
  pin: (id: string) => void;
  choose: (id: string, checked: boolean) => void;
  inspect: (event: Event) => void;
};

export const LogEntry = memo(function LogEntry({
  event: e,
  batch,
  start,
  size,
  search,
  checked,
  selecting,
  active,
  pinned,
  disabled,
  choose,
  focus,
  pin,
  inspect,
}: EntryProps) {
  const selectionId = useId();
  const context = matchContext(e, batch, search);
  const year = localInput(new Date(e.at)).slice(0, 4);
  const title =
    (e.pond || "交接單") + " " + kinds[e.kind] + " " + e.at.slice(0, 19).replace("T", " ");
  return (
    <div
      className="log-item"
      data-event-id={e.id}
      data-checked={checked}
      data-active={active}
      data-pinned={pinned}
      style={{ height: size, transform: "translateY(" + start + "px)" }}
      onPointerEnter={(ev) => {
        if (ev.pointerType !== "touch" && !selecting) focus(e.id);
      }}
      onFocus={() => focus(e.id)}
    >
      <label className="log-check" htmlFor={selectionId} inert={!selecting}>
        <SpringCheck
          id={selectionId}
          checked={checked}
          aria-label={"選取 " + title}
          disabled={disabled}
          onChange={(ev) => choose(e.id, ev.target.checked)}
        />
      </label>
      <button
        className={"log-row" + (e.replacedBy ? " corrected" : "")}
        type="button"
        disabled={disabled}
        aria-pressed={selecting ? checked : undefined}
        onClick={() => (selecting ? choose(e.id, !checked) : inspect(e))}
      >
        <EntryIcon kind={e.kind} size={19} />
        <span className="log-message">
          <span className="log-title">
            <strong>
              <PondCode code={e.pond || ""}>
                <Hit text={e.pond || "交接單"} search={search} />
              </PondCode>
            </strong>
            <span>{kinds[e.kind]}</span>
            <span className="sr-only">
              {sites[e.site]} · {origin(e)}
            </span>
          </span>
          <span className="log-summary">
            {e.replacedBy ? "已更正 · " : e.supersedes ? "修訂 · " : ""}
            {context && context !== e.summary && (
              <span className="log-context">
                <Hit text={context} search={search} />
              </span>
            )}
            <span>
              <Hit text={e.summary} search={search} />
            </span>
          </span>
        </span>
        <span className="log-byline">
          <time dateTime={e.at}>
            {year !== today().slice(0, 4) && year + "/"}
            {formatTime(e.at)}
          </time>
          <span className="log-actor">
            <Hit text={e.actor} search={search} />
          </span>
        </span>
      </button>
      <button
        type="button"
        className="log-pin"
        disabled={disabled}
        aria-label={(pinned ? "取消釘選 " : "釘選 ") + title}
        title={pinned ? "取消釘選" : "釘選這筆預覽"}
        onClick={() => pin(e.id)}
      >
        {pinned ? <PinOff size={15} /> : <Pin size={15} />}
      </button>
    </div>
  );
});
