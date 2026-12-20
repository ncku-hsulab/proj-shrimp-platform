import { PondCode } from "@/components/PondCode";
import { Selector } from "@ui";
import { useLayoutEffect, useRef, useSyncExternalStore, type KeyboardEvent } from "react";
import { RosterPager, useRosterPage } from "@/components/RosterPager";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { shortDate } from "@/lib/time";
import { formatted, pendingLabel, type Profile } from "./records";

type Props = {
  rows: Profile[];
  selected?: Profile;
  pick: (id: string) => void;
  filter: string;
};

const mobile = () => matchMedia("(max-width: 960px)");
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
  tabStop,
}: {
  profile: Profile;
  tabStop: boolean;
  onKey: (event: KeyboardEvent<HTMLButtonElement>) => void;
} & Pick<Props, "selected" | "pick">) {
  const a = p.animal;
  const chosen = a.id === selected?.animal.id;
  const status = pendingLabel(p);
  return (
    <button
      className="brood-person"
      type="button"
      aria-pressed={chosen}
      tabIndex={tabStop ? 0 : -1}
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
        <span>
          <PondCode site="annan" code={a.pond} />
        </span>
        <small>{a.sex === "F" ? "母蝦" : "公蝦"}</small>
      </span>
      <span>
        {a.weightG === undefined ? "—" : formatted(a.weightG) + " g"}
        {status && <small className="brood-status">{status}</small>}
      </span>
    </button>
  );
}

function DesktopRoster({ rows, selected, pick, filter }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const focus = useRef(false);
  const index = selected ? rows.indexOf(selected) : 0;
  const page = useRosterPage(rows.length, index, filter + ":" + selected?.animal.id);
  const tabStop = page.start === page.current ? index : page.start;

  useLayoutEffect(() => {
    if (!focus.current) return;
    list.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus();
    focus.current = false;
  }, [tabStop]);

  function choose(id: string) {
    page.turn();
    pick(id);
  }
  function onKey(event: KeyboardEvent<HTMLButtonElement>, at: number) {
    const next = (
      {
        ArrowDown: at + 1,
        ArrowUp: at - 1,
        Home: 0,
        End: rows.length - 1,
        PageUp: at - page.size,
        PageDown: at + page.size,
      } as Record<string, number>
    )[event.key];
    if (next === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const i = Math.max(0, Math.min(rows.length - 1, next));
    if (i === at) return;
    focus.current = true;
    choose(rows[i].animal.id);
  }

  return (
    <>
      <RosterPager page={page} label="眼標" />
      <div className="brood-columns" aria-hidden="true">
        <span>眼標 / 來源批次</span>
        <span>缸號</span>
        <span>最近體重</span>
      </div>
      <div className="brood-list roster-page" ref={list} key={page.start}>
        {rows.slice(page.start, page.end).map((p, i) => (
          <Item
            key={p.animal.id}
            profile={p}
            selected={selected}
            tabStop={page.start + i === tabStop}
            pick={choose}
            onKey={(event) => onKey(event, page.start + i)}
          />
        ))}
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
    <div className="brood-picker sticky-edge">
      <button
        type="button"
        aria-label="上一尾"
        disabled={index <= 0}
        onClick={() => pick(rows[index - 1].animal.id)}
      >
        <ChevronLeft size={18} />
      </button>
      <Selector
        aria-label="選擇眼標"
        className="brood-mobile-select"
        triggerContent={
          selected && (
            <>
              <span>
                {selected.animal.tag} · <PondCode site="annan" code={selected.animal.pond} />
              </span>
              <ChevronDown size={15} aria-hidden />
            </>
          )
        }
        value={selected?.animal.id ?? ""}
        onValueChange={(nextChoice) => pick(nextChoice)}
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
      </Selector>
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
