import {
  Children,
  Fragment,
  isValidElement,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type AriaAttributes,
  type KeyboardEvent,
  type ReactNode,
  type OptionHTMLAttributes,
} from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { FieldLabel } from "../Field";
import { PickerLayer, FormValue } from "./PickerLayer";
import { clamp } from "./position";

type Item = { value: string; label: string; disabled?: boolean; hidden?: boolean; group?: string };
type Props = Pick<AriaAttributes, "aria-label" | "aria-invalid"> & {
  value: string | number;
  onValueChange: (next: string) => void;
  children: ReactNode;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  className?: string;
  icon?: (value: string) => ReactNode;
  renderOption?: (value: string) => ReactNode;
  triggerContent?: ReactNode;
  onClosed?: () => void;
  menuHeader?: (close: () => void) => ReactNode;
};

// Option declarations supply data only. Labels, values and grouping stay
// together in the feature, including when the catalog changes in place.
function options(children: ReactNode, group?: string, items: Item[] = []) {
  Children.forEach(children, (node) => {
    if (!isValidElement<OptionHTMLAttributes<HTMLOptionElement>>(node)) return;
    const { label, value, children: content, disabled, hidden } = node.props;
    if (node.type === Fragment || node.type === "optgroup") {
      options(content, label ?? group, items);
    } else if (node.type === "option") {
      const text =
        label ??
        Children.toArray(content)
          .filter((part) => typeof part === "string" || typeof part === "number")
          .join("")
          .trim();
      items.push({ value: String(value ?? text), label: text, disabled, hidden, group });
    }
  });
  return items;
}
const fold = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/gu, "");

export function Selector({
  value,
  children,
  onValueChange,
  name,
  disabled,
  required,
  icon,
  renderOption,
  triggerContent,
  menuHeader,
  onClosed,
  className = "",
  ...aria
}: Props) {
  const [open, setOpen] = useState(false);
  const [attempted, check] = useState(false);
  const [search, setSearch] = useState("");
  const field = useContext(FieldLabel);
  const label = aria["aria-label"] || field || "選擇項目";
  const items = options(children);
  const selected = items.find((o) => o.value === String(value));
  const invalid = required && attempted && !selected?.value;
  function show(next: boolean) {
    if (next) setSearch("");
    setOpen(next);
  }
  const description = useId();
  return (
    <>
      <PickerLayer
        onClosed={onClosed}
        open={open}
        change={show}
        label={label}
        kind="menu"
        popupId={description + "-popup"}
        trigger={
          <button
            type="button"
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- Select-only combobox opening the custom aligned dialog.
            role="combobox"
            aria-controls={open ? description + "-popup" : undefined}
            disabled={disabled}
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-label={aria["aria-label"] || field || undefined}
            aria-describedby={description}
            aria-required={required}
            aria-invalid={aria["aria-invalid"] || invalid || undefined}
            data-name={name}
            data-value={value}
            className={"choice-trigger " + className}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              const type =
                e.key.length === 1 && e.key !== " " && !e.altKey && !e.metaKey && !e.ctrlKey;
              if (e.key === "ArrowDown" || e.key === "ArrowUp" || type) {
                e.preventDefault();
                setSearch(type ? e.key : "");
                setOpen(true);
              }
            }}
          >
            {triggerContent ?? (selected && icon?.(selected.value))}
            <span className={triggerContent ? "sr-only" : undefined} id={description}>
              {selected?.label ?? "請選擇"}
            </span>
            {!triggerContent && <ChevronDown size={15} aria-hidden />}
          </button>
        }
      >
        {menuHeader?.(() => show(false))}
        <OptionList
          items={items.filter((o) => !o.hidden && (!required || !!o.value))}
          label={label}
          invalid={invalid}
          value={String(value)}
          icon={icon}
          renderOption={renderOption}
          initial={search}
          choose={(v) => {
            show(false);
            onValueChange(v);
          }}
        />
      </PickerLayer>
      <FormValue
        disabled={disabled}
        name={name}
        value={selected?.value ?? ""}
        required={required}
        reveal={() => {
          check(true);
          show(true);
        }}
      />
    </>
  );
}

function OptionList({
  items,
  label,
  value,
  icon,
  renderOption,
  choose,
  initial,
  invalid,
}: {
  items: Item[];
  label: string;
  value: string;
  icon?: Props["icon"];
  renderOption?: Props["renderOption"];
  choose: (v: string) => void;
  initial: string;
  invalid?: boolean;
}) {
  const id = useId();
  const [query, filter] = useState(initial);
  const [active, point] = useState(value);
  const list = useRef<HTMLDivElement>(null);
  const find = useRef<HTMLInputElement>(null);
  const searchable = items.length > 8 || !!initial;
  const matches = query
    ? items.filter((o) => fold(o.label + " " + (o.group ?? "")).includes(fold(query)))
    : items;
  const enabled = matches.filter((o) => !o.disabled);
  const current = enabled.find((o) => o.value === active) ?? enabled[0];
  const optionId = (index: number) => id + "-" + index;
  const cursor = current ? optionId(matches.indexOf(current)) : undefined;
  const glide = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const mark = glide.current;
    if (!mark) return;
    const row = cursor ? document.getElementById(cursor) : null;
    if (!row) {
      mark.removeAttribute("data-ready");
      return;
    }
    const place = () => {
      mark.style.height = row.offsetHeight + "px";
      mark.style.transform = "translateY(" + row.offsetTop + "px)";
    };
    place();
    // The row takes its final height after the layer has measured the trigger.
    const observer = new ResizeObserver(place);
    observer.observe(row);
    const frame = requestAnimationFrame(() => mark.setAttribute("data-ready", ""));
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [cursor, query]);
  function move(index: number) {
    const next = enabled[clamp(index, 0, enabled.length - 1)];
    if (!next) return;
    point(next.value);
    const root = list.current;
    const row = document.getElementById(optionId(matches.indexOf(next)));
    if (!root || !row) return;
    if (row.offsetTop < root.scrollTop) root.scrollTop = row.offsetTop;
    if (row.offsetTop + row.offsetHeight > root.scrollTop + root.clientHeight)
      root.scrollTop = row.offsetTop + row.offsetHeight - root.clientHeight;
  }
  function change(s: string) {
    filter(s);
    point("");
    if (list.current) list.current.scrollTop = 0;
  }
  function key(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing) return;
    const index = current ? enabled.indexOf(current) : 0;
    const typing = e.target === find.current;
    switch (e.key) {
      case "ArrowDown":
        move(index + 1);
        break;
      case "ArrowUp":
        move(index - 1);
        break;
      case "PageDown":
        move(index + 6);
        break;
      case "PageUp":
        move(index - 6);
        break;
      case "Home":
        if (typing) return;
        move(0);
        break;
      case "End":
        if (typing) return;
        move(enabled.length - 1);
        break;
      case " ":
      case "Enter":
        if (typing && e.key === " ") return;
        if (current) choose(current.value);
        break;
      default: {
        if (typing || e.ctrlKey || e.altKey || e.metaKey || e.key.length !== 1) return;
        if (searchable) {
          find.current?.focus({ preventScroll: true });
          change(query + e.key);
        } else {
          const start = enabled.findIndex((o) => fold(o.label).startsWith(fold(e.key)));
          if (start >= 0) move(start);
        }
      }
    }
    e.preventDefault();
  }
  return (
    <>
      {invalid && (
        <p role="alert" className="picker-error">
          請選擇{label}
        </p>
      )}
      {searchable && (
        <label className="picker-search">
          <Search size={17} aria-hidden />
          <input
            ref={find}
            type="search"
            autoComplete="off"
            aria-label={"搜尋" + label}
            placeholder={"搜尋" + label}
            aria-controls={id}
            aria-activedescendant={cursor}
            value={query}
            data-picker-focus={initial ? true : undefined}
            onKeyDown={key}
            onChange={(e) => change(e.target.value)}
          />
        </label>
      )}
      <div
        className="picker-options"
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- The search input and the custom list share a virtual cursor.
        role="listbox"
        aria-label={label}
        id={id}
        ref={list}
        onKeyDown={key}
        tabIndex={0}
        data-picker-focus={initial ? undefined : true}
        aria-activedescendant={cursor}
      >
        <span ref={glide} className="picker-glide" aria-hidden />
        {matches.map((o, i) => (
          <Fragment key={o.value}>
            {o.group && matches[i - 1]?.group !== o.group && (
              <div className="picker-group" aria-hidden>
                {o.group}
              </div>
            )}
            <button
              type="button"
              id={optionId(i)}
              // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- Virtual focus stays in the list or search field.
              role="option"
              data-value={o.value}
              aria-selected={o.value === value}
              tabIndex={-1}
              data-current={o === current || undefined}
              disabled={o.disabled}
              onMouseMove={() => {
                if (!o.disabled) point(o.value);
              }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(o.value)}
            >
              {icon?.(o.value)}
              <span>{renderOption?.(o.value) ?? o.label}</span>
              {o.value === value && <Check size={17} aria-hidden />}
            </button>
          </Fragment>
        ))}
        {!matches.length && <output className="picker-no-results">沒有符合的項目</output>}
      </div>
    </>
  );
}
