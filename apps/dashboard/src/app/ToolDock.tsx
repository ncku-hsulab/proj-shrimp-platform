import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { House, Moon, Search, Sun } from "lucide-react";
import { useJump } from "@/hooks/useJump";
import { Lookup } from "@/features/overview/Lookup";
import { writable } from "@/lib/farm";
import { useAppearance } from "./Appearance";
import { EntryTray } from "./EntryTray";
import { useApp } from "./context";
import { useWorkspaceState, useWorkspaceWriter } from "./state";
import "@/styles/dock.css";

export function ToolDock({ path }: { path: string }) {
  const { site, area, user, select } = useApp();
  const [find, show] = useWorkspaceState("pondLookup", false);
  const { theme, change } = useAppearance();
  const jump = useJump();
  const write = useWorkspaceWriter();
  const navigate = useNavigate();
  const dark = theme === "dark";
  const title = dark ? "切換亮色" : "切換純黑";
  useEffect(() => {
    function search(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        document.querySelector('[role="dialog"]') ||
        !(e.target instanceof Element) ||
        e.target.closest("input,select,textarea,[contenteditable]")
      )
        return;
      if (e.key === "/" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        show(true);
      }
    }
    window.addEventListener("keydown", search);
    return () => window.removeEventListener("keydown", search);
  }, [show]);
  return (
    <>
      <nav className="tool-dock" aria-label="快捷工具">
        <button
          type="button"
          className="dock-action pond-switcher"
          aria-label="搜尋池號或批次"
          aria-haspopup="dialog"
          aria-keyshortcuts="Control+K Meta+K /"
          data-hint="搜尋池位　/"
          onClick={() => show(true)}
        >
          <Search size={19} />
        </button>
        {area === "work" && writable(user, site) && <EntryTray dock />}
        <button
          type="button"
          className="dock-action"
          aria-label={title}
          data-hint={title}
          onClick={() => change(dark ? "light" : "dark")}
        >
          {dark ? <Sun size={19} /> : <Moon size={18} />}
        </button>
        <Link to="/" className="dock-action home-link" data-hint="回首頁" aria-label="回首頁">
          <House size={18} />
        </Link>
      </nav>
      {path !== "/dashboard" && path !== "/ponds" && (
        <Lookup
          open={find}
          close={() => show(false)}
          choose={(p) => {
            show(false);
            if (area === "browse") {
              jump.pond(site, p.code);
              return;
            }
            write("deskArea/" + site, "");
            select(site, p.code);
            void navigate({ to: "/ponds" });
          }}
        />
      )}
    </>
  );
}
