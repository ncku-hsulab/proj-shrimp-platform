import { Search } from "lucide-react";
import { statusNames } from "@/lib/farm";
import type { Pond } from "@/api/types";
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
          if (!onEnter || e.key !== "Enter" || e.defaultPrevented) return;
          if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
          // Opening a dialog moves focus. Don't also activate its first button.
          e.preventDefault();
          onEnter();
        }}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
export { Segments } from "@ui";
