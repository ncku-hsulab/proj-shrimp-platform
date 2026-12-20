import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { Segments } from "@ui";

const preference = "field.appearance";
const lightBar = "#f6f5f2";
const inkBar = "#000000";
export const beforePaint = `try{const light=localStorage.getItem("${preference}")==="light";document.documentElement.dataset.theme=light?"light":"dark";if(light)document.querySelector('meta[name="theme-color"]')?.setAttribute("content","${lightBar}");}catch{}`;
const modes = [
  {
    value: "dark",
    label: (
      <>
        <Moon size={15} />
        純黑
      </>
    ),
  },
  {
    value: "light",
    label: (
      <>
        <Sun size={15} />
        亮色
      </>
    ),
  },
] as const;
type Theme = (typeof modes)[number]["value"];
function current(): Theme {
  const mode = typeof document !== "undefined" && document.documentElement.dataset.theme;
  return mode === "light" ? "light" : "dark";
}
// Use the same value in TanStack HeadContent and the early paint script.
// A different value during hydration creates a second browser colour tag.
export function barColor(mode = current()) {
  return mode === "light" ? lightBar : inkBar;
}

function watchTheme(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}
export function useAppearance() {
  const theme = useSyncExternalStore(watchTheme, current, current);
  function change(next: Theme) {
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", barColor(next));
    try {
      localStorage.setItem(preference, next);
    } catch {
      /* Storage can be restricted in a webview. */
    }
  }
  return { theme, change };
}
export function Appearance() {
  const { theme, change } = useAppearance();
  return <Segments name="顯示外觀" value={theme} items={modes} choose={change} />;
}
