import { useEffect, useState } from "react";
import { Contrast, Moon, Sun } from "lucide-react";
import { Segments } from "@ui";

const preference = "field.appearance";
const lightBar = "#f6f5f2";
const inkBar = "#1c1d20";
export const beforePaint = `try{const mode=localStorage.getItem("${preference}");if(mode==="light"||mode==="dark")document.documentElement.dataset.theme=mode;if(mode==="light")document.querySelector('meta[name="theme-color"]')?.setAttribute("content","${lightBar}");}catch{}`;
const modes = [
  {
    value: "split",
    label: (
      <>
        <Contrast size={15} />
        雙色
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
  {
    value: "dark",
    label: (
      <>
        <Moon size={15} />
        深色
      </>
    ),
  },
] as const;
type Theme = (typeof modes)[number]["value"];
function current(): Theme {
  const mode = typeof document !== "undefined" && document.documentElement.dataset.theme;
  return mode === "light" || mode === "dark" ? mode : "split";
}
export function Appearance() {
  const [theme, set] = useState(current);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "split") delete root.dataset.theme;
    else root.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "light" ? lightBar : inkBar);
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
