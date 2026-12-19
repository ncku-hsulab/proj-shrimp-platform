import { useLayoutEffect, useRef, useSyncExternalStore, type KeyboardEvent } from "react";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useWorkspaceRef } from "@/app/state";
import { shortDate } from "@/lib/time";
import { formatted, pendingLabel, type Profile } from "./records";

type Props = {
  rows: Profile[];
  selected?: Profile;
  pick: (id: string) => void;
  filter: string;
};

const mobile = () => matchMedia("(max-width: 785px)");
function listen(onChange: () => void) {
  const media = mobile();
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function Item({
  profile: p,
  selected,
  pick,
  onKey,
}: { profile: Profile; onKey: (event: KeyboardEvent<HTMLButtonElement>) => void } & Pick<
  Props,
  "selected" | "pick"
>) {
  const a = p.animal;
  const chosen = a.id === selected?.animal.id;
  const status = pendingLabel(p);
  return (
    <button
      className="brood-person"
      type="button"
      aria-pressed={chosen}
      tabIndex={chosen ? 0 : -1}
      onKeyDown={onKey}
      onClick={() => pick(a.id)}
    >
      <span>
        <strong>{a.tag}</strong>
        <span className="brood-person-batch">
          {a.retiredAt ? shortDate(a.retiredAt) + " 離場 · " : ""}
          {p.batch?.name ?? "未記錄批次"}
        </span>
      </span>
      <span>
        <span>{a.pond}</span>
        <small>{a.sex === "F" ? "母蝦" : "公蝦"}</small>
      </span>
      <span>
        {a.weightG === undefined ? "—" : formatted(a.weightG) + " g"}
        {status && <small className="brood-status">{status}</small>}
      </span>
    </button>
  );
}

// Keep CSS height and the virtual scroll stride identical, including borders.
const rowHeight = 62;

function DesktopRoster({ rows, selected, pick, filter }: Props) {
  "use no memo";
  const scroll = useRef<HTMLDivElement>(null);
  const position = useWorkspaceRef("brood:position", { filter: "", offset: 0, index: -1 });
  const index = selected ? rows.indexOf(selected) : 0;
  const large = rows.length > 50;
  const previous = useRef<number | null>(null);
  const focus = useRef(false);
  // Retain the selected button as a keyboard target after manual scrolling.
  // oxlint-disable-next-line react/incompatible-library
  const virtual = useVirtualizer({
    enabled: large,
    count: rows.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => rowHeight,
    getItemKey: (i) => rows[i].animal.id,
    overscan: 6,
    rangeExtractor: (range) => {
      const items = defaultRangeExtractor(range);
      return items.includes(index) ? items : [...items, index].sort((a, b) => a - b);
    },
  });

  useLayoutEffect(() => {
    const list = scroll.current;
    if (!list) return;
    const last = position.current;
    const restore =
      filter === last.filter && index === last.index
        ? last.offset
        : Math.max(0, index - 2) * rowHeight;
    if (previous.current === null) list.scrollTop = restore;
    else if (previous.current !== index) {
      if (large) virtual.scrollToIndex(index, { align: "auto" });
      else if (index * rowHeight < list.scrollTop) list.scrollTop = index * rowHeight;
      else if ((index + 1) * rowHeight > list.scrollTop + list.clientHeight)
        list.scrollTop = (index + 1) * rowHeight - list.clientHeight;
    }
    previous.current = index;
    if (focus.current) {
      list
        .querySelector<HTMLButtonElement>('[aria-pressed="true"]')
        ?.focus({ preventScroll: true });
      focus.current = false;
    }
  }, [index, large, virtual, position, filter]);

  function choose(id: string) {
    if (scroll.current)
      position.current = {
        filter,
        offset: scroll.current.scrollTop,
        index: rows.findIndex((p) => p.animal.id === id),
      };
    pick(id);
  }
  function onKey(event: KeyboardEvent<HTMLButtonElement>) {
    const page = Math.max(1, Math.floor((scroll.current?.clientHeight ?? 0) / rowHeight) - 1);
    const next = (
      {
        ArrowDown: index + 1,
        ArrowUp: index - 1,
        Home: 0,
        End: rows.length - 1,
        PageUp: index - page,
        PageDown: index + page,
      } as Record<string, number>
    )[event.key];
    if (next === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const i = Math.max(0, Math.min(rows.length - 1, next));
    if (i === index) return;
    focus.current = true;
    choose(rows[i].animal.id);
  }

  return (
    <>
      <div className="brood-columns" aria-hidden="true">
        <span>眼標 / 來源批次</span>
        <span>缸號</span>
        <span>最近體重</span>
      </div>
      <div
        className="brood-list"
        ref={scroll}
        onScroll={(event) => {
          position.current = { filter, offset: event.currentTarget.scrollTop, index };
        }}
      >
        {large ? (
          <ul style={{ height: virtual.getTotalSize(), position: "relative" }}>
            {virtual.getVirtualItems().map((row) => (
              <li
                key={row.key}
                aria-setsize={rows.length}
                aria-posinset={row.index + 1}
                style={{
                  position: "absolute",
                  width: "100%",
                  transform: "translateY(" + row.start + "px)",
                }}
              >
                <Item profile={rows[row.index]} selected={selected} pick={choose} onKey={onKey} />
              </li>
            ))}
          </ul>
        ) : (
          rows.map((p) => (
            <Item key={p.animal.id} profile={p} selected={selected} pick={choose} onKey={onKey} />
          ))
        )}
      </div>
    </>
  );
}
export function Roster(props: Props) {
  const { rows, selected, pick } = props;
  const phone = useSyncExternalStore(
    listen,
    () => mobile().matches,
    () => false,
  );
  if (!rows.length) return null;
  if (!phone) return <DesktopRoster key={props.filter} {...props} />;
  const index = selected ? rows.indexOf(selected) : 0;
  return (
    <div className="brood-picker">
      <button
        type="button"
        aria-label="上一尾"
        disabled={index <= 0}
        onClick={() => pick(rows[index - 1].animal.id)}
      >
        <ChevronLeft size={18} />
      </button>
      <select
        aria-label="選擇眼標"
        className="brood-mobile-select"
        value={selected?.animal.id ?? ""}
        onChange={(e) => pick(e.target.value)}
      >
        {rows.map((p) => (
          <option key={p.animal.id} value={p.animal.id}>
            {[
              p.animal.tag,
              p.animal.pond,
              p.animal.retiredAt
                ? shortDate(p.animal.retiredAt) + " 離場"
                : pendingLabel(p) || (p.animal.sex === "F" ? "母蝦" : "公蝦"),
            ]
              .filter(Boolean)
              .join(" · ")}
          </option>
        ))}
      </select>
      <button
        type="button"
        aria-label="下一尾"
        disabled={index + 1 >= rows.length}
        onClick={() => pick(rows[index + 1].animal.id)}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
}
