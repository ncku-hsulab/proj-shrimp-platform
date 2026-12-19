import { Search } from "lucide-react";
import { useApp } from "@/app/context";
import { sites, statusNames } from "@/lib/farm";
import type { Site } from "@/api/client";
import type { Pond } from "@/api/types";
import type { ReactNode } from "react";

export function SitePicker({ onSwitch }: { onSwitch?: (site: Site) => void }) {
  const { site, select } = useApp();
  return (
    <fieldset className="segments" aria-label="場別">
      {(["annan", "hualien"] as const).map((k) => (
        <button
          key={k}
          type="button"
          aria-pressed={site === k}
          onClick={() => {
            select(k);
            onSwitch?.(k);
          }}
        >
          {sites[k]}
        </button>
      ))}
    </fieldset>
  );
}
export function Status({ pond }: { pond: Pond }) {
  return <span className={"chip " + pond.status}>{statusNames[pond.status]}</span>;
}
export function SearchBox({
  value,
  onChange,
  placeholder = "搜尋池號或批次",
  onEnter,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  onEnter?: () => void;
}) {
  return (
    <label className="search">
      <Search size={16} />
      <input
        type="search"
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) onEnter?.();
        }}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
export function Segments<T extends string>({
  name,
  value,
  items,
  choose,
}: {
  name: string;
  value: T;
  items: ReadonlyArray<{ value: T; label: ReactNode }>;
  choose: (value: T) => void;
}) {
  return (
    <fieldset className="segments" aria-label={name}>
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          onClick={() => choose(item.value)}
          aria-pressed={item.value === value}
        >
          {item.label}
        </button>
      ))}
    </fieldset>
  );
}
