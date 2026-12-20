import { PondCode } from "@/components/PondCode";
import { origin } from "./ledger";
import { Fragment } from "react";
import { ArrowUpRight, Pin, PinOff, X } from "lucide-react";
import { Button, ScrollEdge, ScrollStart } from "@ui";
import type { Batch, Event } from "@/api/types";
import { kinds, sites } from "@/lib/farm";
import { details } from "./details";
import { EntryIcon, Hit } from "./EntryText";

type Props = {
  visible: boolean;
  event: Event;
  batch?: Batch;
  search: string;
  pinned: boolean;
  toggle: () => void;
  close: () => void;
  open: () => void;
};

export function EntryPreview({
  visible,
  event,
  batch,
  search,
  pinned,
  toggle,
  close,
  open,
}: Props) {
  const state = event.replacedBy ? "已更正" : event.supersedes ? "修訂版" : undefined;
  return (
    <aside inert={!visible} aria-hidden={!visible} className="log-preview" aria-label="作業預覽">
      <header>
        <h2>{pinned ? "已釘選" : "預覽"}</h2>
        <button
          type="button"
          aria-label={pinned ? "取消釘選" : "釘選預覽"}
          title={pinned ? "取消釘選" : "釘選預覽"}
          onClick={toggle}
        >
          {pinned ? <PinOff size={15} /> : <Pin size={15} />}
        </button>
        <button type="button" aria-label="關閉預覽" title="關閉預覽" onClick={close}>
          <X size={17} />
        </button>
      </header>
      <div className="log-preview-content" key={event.id}>
        <ScrollStart />
        <div className="log-preview-title">
          <EntryIcon kind={event.kind} size={20} />
          <h3>
            <PondCode code={event.pond || ""}>
              <Hit text={event.pond || "交接單"} search={search} />
            </PondCode>{" "}
            · {kinds[event.kind]}
          </h3>
          {state && <span>{state}</span>}
        </div>
        <p>
          {sites[event.site]} ·{" "}
          <time dateTime={event.at}>{event.at.slice(0, 19).replace("T", " ")}</time>
        </p>
        <dl>
          {details(event).map(([key, value], i) => (
            <Fragment key={i}>
              <dt>{key}</dt>
              <dd>
                <Hit text={value} search={search} />
              </dd>
            </Fragment>
          ))}
        </dl>
        <dl>
          {batch && (
            <>
              <dt>批次</dt>
              <dd>
                <Hit text={batch.name} search={search} />
              </dd>
            </>
          )}
          {batch?.family && (
            <>
              <dt>家系</dt>
              <dd>
                <Hit text={batch.family} search={search} />
              </dd>
            </>
          )}
          <dt>登記人</dt>
          <dd>
            <Hit text={event.actor} search={search} />
          </dd>
          <dt>來源</dt>
          <dd>
            {origin(event)}
            {event.paperIndex !== undefined && " · 第 " + (event.paperIndex + 1) + " 列"}
          </dd>
          <dt>登記時間</dt>
          <dd>{event.recorded.slice(0, 19).replace("T", " ")}</dd>
        </dl>
        <ScrollEdge />
      </div>
      <footer>
        <Button onClick={open} size="sm">
          開啟完整紀錄
          <ArrowUpRight size={15} />
        </Button>
      </footer>
    </aside>
  );
}
