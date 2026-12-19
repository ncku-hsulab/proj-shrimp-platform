import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ChevronRight } from "lucide-react";
import { useWorkspaceState } from "@/app/state";
import { pendingLabel, type Profile } from "./records";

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
}: { profile: Profile } & Pick<Props, "selected" | "pick">) {
  const a = p.animal;
  const status = pendingLabel(p);
  return (
    <button
      className="brood-person"

      type="button"
      aria-pressed={a.id === selected?.animal.id}
      onClick={() => pick(a.id)}
    >
      <span>
        <strong>{a.tag}</strong>
        <span className="brood-person-batch">{p.batch?.name ?? "未記錄批次"}</span>
      </span>
      <span>
        <span>{a.pond}</span>
        {status ? (
          <small className="brood-status">{status}</small>
        ) : (
          <small>{a.sex === "F" ? "母蝦" : "公蝦"}</small>
        )}
      </span>
      <ChevronRight size={15} aria-hidden="true" />
    </button>
  );
}

function DesktopRoster({ rows, selected, pick, filter }: Props) {
  "use no memo";
  const scroll = useRef<HTMLDivElement>(null);
  const [last, setLast] = useWorkspaceState("brood:scroll", { filter: "", offset: 0, index: -1 });
  const index = selected ? rows.indexOf(selected) : 0;
  const restore =
    filter === last.filter && index === last.index ? last.offset : Math.max(0, index - 2) * 68;
  const large = rows.length > 50;
  // TanStack Virtual mutates its instance on scroll. Keep it local to this
  // uncompiled component and pass only profile data to the row components.
  // oxlint-disable-next-line react/incompatible-library
  const virtual = useVirtualizer({
    enabled: large,
    count: rows.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => 66,
    gap: 2,
    initialOffset: restore,
    getItemKey: (i) => rows[i].animal.id,
    overscan: 6,
  });
  const previous = useRef<number | null>(null);
  useLayoutEffect(() => {
    const list = scroll.current;
    if (!list) return;
    if (previous.current === null) {
      if (!large) list.scrollTop = restore;
    } else if (index !== previous.current) {
      if (large) virtual.scrollToIndex(index, { align: "auto" });
      else if (index * 68 < list.scrollTop || index * 68 + 66 > list.scrollTop + list.clientHeight)
        list.scrollTop = restore;
    }
    previous.current = index;
  }, [index, large, restore, virtual]);

  function choose(id: string) {
    if (scroll.current)
      setLast({
        filter,
        offset: scroll.current.scrollTop,
        index: rows.findIndex((p) => p.animal.id === id),
      });
    pick(id);
  }

  return (
    <div
      className="brood-list"
      ref={scroll}
      onScroll={(event) => setLast({ filter, offset: event.currentTarget.scrollTop, index })}
    >
      {large ? (
        <ul
          style={{
            height: virtual.getTotalSize(),
            position: "relative",
            listStyle: "none",
            padding: 0,
            margin: 0,
          }}
        >
          {virtual.getVirtualItems().map((row) => (
            <li
              aria-setsize={rows.length}
              aria-posinset={row.index + 1}
              key={row.key}
              style={{
                position: "absolute",
                width: "100%",
                transform: "translateY(" + row.start + "px)",
              }}
            >
              <Item profile={rows[row.index]} selected={selected} pick={choose} />
            </li>
          ))}
        </ul>
      ) : (
        rows.map((p) => <Item key={p.animal.id} profile={p} selected={selected} pick={choose} />)
      )}
    </div>
  );
}

export function Roster(props: Props) {
  const { rows, selected, pick } = props;
  const phone = useSyncExternalStore(
    listen,
    () => mobile().matches,
    () => false,
  );
  if (!rows.length) return <p className="brood-quiet">沒有符合條件的眼標</p>;
  if (!phone) return <DesktopRoster key={props.filter} {...props} />;
  return (
    <select
      aria-label="選擇眼標"
      className="brood-mobile-select"
      value={selected?.animal.id ?? ""}
      onChange={(e) => pick(e.target.value)}
    >
      {rows.map((p) => (
        <option key={p.animal.id} value={p.animal.id}>
          {[p.animal.tag, p.animal.pond, pendingLabel(p), p.batch?.name]
            .filter(Boolean)
            .join(" · ")}
        </option>
      ))}
    </select>
  );
}
