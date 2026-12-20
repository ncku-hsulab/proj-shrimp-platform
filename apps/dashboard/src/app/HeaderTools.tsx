import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { House, Search } from "lucide-react";
import { useJump } from "@/hooks/useJump";
import { Lookup } from "@/features/overview/Lookup";
import { Account } from "./Account";
import { useApp } from "./context";
import { useWorkspaceState, useWorkspaceWriter } from "./state";

export function HeaderTools({ path, logout }: { path: string; logout: () => void }) {
  const { site, area, select } = useApp();
  const [find, show] = useWorkspaceState("pondLookup", false);
  const jump = useJump();
  const write = useWorkspaceWriter();
  const navigate = useNavigate();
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
      <nav className="header-tools" aria-label="快捷工具">
        <button
          type="button"
          className="header-tool pond-switcher"
          aria-label="搜尋池號或批次"
          aria-haspopup="dialog"
          aria-keyshortcuts="Control+K Meta+K /"
          data-hint="搜尋池位　/"
          onClick={() => show(true)}
        >
          <Search size={19} />
        </button>
        <Link to="/" className="header-tool home-link" data-hint="回首頁" aria-label="回首頁">
          <House size={18} />
        </Link>
        <Account logout={logout} />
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
