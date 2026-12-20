import { Link } from "@tanstack/react-router";
import { ChevronLeft, House } from "lucide-react";
import { useCompact } from "@/hooks/useCompact";
import { sites } from "@/lib/farm";
import { Account } from "./Account";
import { useApp } from "./context";
import { useRoutePath } from "./routing/RouteFrame";
import { dashboard, routeInfo } from "./routing/destinations";
import { NavItem } from "./routing/NavItem";
import { DesktopMenu } from "./DesktopMenu";
import { ToolDock } from "./ToolDock";
import { MobileMenu } from "./MobileMenu";
import "@/styles/navigation.css";

export function Navigation({ logout }: { logout: () => void }) {
  const { board, site, area } = useApp();
  const path = useRoutePath();
  const { active } = routeInfo(path);
  const compact = useCompact();
  const pending = board.shipments.filter(
    (s) => s.target === site && s.received === undefined,
  ).length;
  const analysis = area === "browse";
  return (
    <>
      <a className="skip-link" href="#content">
        跳到主要內容
      </a>
      {area === "home" ? (
        <header className="home-controls">
          {path !== "/" && (
            <Link to="/" className="home-return">
              <ChevronLeft size={18} />
              選擇場域
            </Link>
          )}
          <Account logout={logout} />
        </header>
      ) : (
        <header
          className="masthead"
          data-field={active === "/dashboard" || undefined}
          data-overview={analysis || undefined}
          data-replay={path === "/history" || undefined}
        >
          <div className="app-bar">
            <div className="app-location">
              {compact && (
                <Link to="/" className="home-link" aria-label="回首頁" title="回首頁">
                  <House size={19} />
                </Link>
              )}
              <strong className="site-caption">{sites[site]}</strong>
            </div>
            {compact ? (
              <>
                <div id="handheld-title" />
                {!analysis && <MobileMenu active={active} pending={pending} />}
              </>
            ) : (
              <DesktopMenu active={active} pending={pending} />
            )}
            <Account logout={logout} />
          </div>
        </header>
      )}
      {!compact && area !== "home" && <ToolDock path={path} />}
      {compact && analysis && (
        <nav className="tab-bar" aria-label="總覽導覽">
          {dashboard.map((item) => (
            <NavItem key={item.to} item={item} active={active} tabs />
          ))}
        </nav>
      )}
    </>
  );
}
