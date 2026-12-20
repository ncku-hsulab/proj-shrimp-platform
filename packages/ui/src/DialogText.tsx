import { useSyncExternalStore } from "react";
import { Segments } from "./Segments";

const key = "field.dialogScale";
const sizes = [
  { value: "1", label: "標準" },
  { value: "1.1", label: "較大" },
  { value: "1.2", label: "特大" },
] as const;
type Scale = (typeof sizes)[number]["value"];
const normal = () => "1" as const;
let fallback: Scale | undefined;
function current() {
  if (fallback) return fallback;
  try {
    const saved = localStorage.getItem(key);
    return sizes.find((s) => s.value === saved)?.value ?? normal();
  } catch {
    return normal();
  }
}
function subscribe(update: () => void) {
  window.addEventListener(key, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(key, update);
    window.removeEventListener("storage", update);
  };
}
function choose(value: Scale) {
  try {
    localStorage.setItem(key, value);
    fallback = undefined;
  } catch {
    fallback = value;
  }
  window.dispatchEvent(new Event(key));
}
export function useDialogScale() {
  return useSyncExternalStore(subscribe, current, normal);
}
export function DialogTextSettings() {
  return <Segments name="表單字級" value={useDialogScale()} items={sizes} choose={choose} />;
}
export function DialogTextButton() {
  const scale = useDialogScale();
  const index = sizes.findIndex((s) => s.value === scale);
  const next = sizes[(index + 1) % sizes.length];
  const title = "表單字級 · " + sizes[index].label + "，切換為" + next.label;
  return (
    <button
      className="dialog-type"
      type="button"
      title={title}
      aria-label={title}
      onClick={() => choose(next.value)}
    >
      <span aria-hidden="true" style={{ fontSize: 15 + index * 2 }}>
        Aa
      </span>
    </button>
  );
}
