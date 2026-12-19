import { useEffect, useState } from "react";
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
export function Appearance() {
  const [theme, set] = useState(current);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", barColor(theme));
  }, [theme]);
  function change(next: Theme) {
    try {
      localStorage.setItem(preference, next);
    } catch {
      /* Restricted storage still allows changes within the tab. */
    }
    set(next);
  }
  return <Segments name="顯示外觀" value={theme} items={modes} choose={change} />;
}
