import { useState } from "react";
import { motion } from "motion/react";
import { useWorkspaceState } from "./state";
import { layoutFor } from "./routing/layout";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, PanelLeftOpen, PanelLeftClose } from "lucide-react";
import { useCompact } from "@/hooks/useCompact";
import { SiteSwitcher } from "./SiteSwitcher";
import { Account } from "./Account";
import { useApp } from "./context";
import { useRoutePath } from "./routing/RouteFrame";
import { daily, dashboard, routeInfo } from "./routing/destinations";
import { NavItem } from "./routing/NavItem";
import { DesktopMenu } from "./DesktopMenu";
import { HeaderTools } from "./HeaderTools";
import { MobileMenu } from "./MobileMenu";
import "@/styles/navigation.css";

export function Navigation({ logout }: { logout: () => void }) {
  const { board, site, area } = useApp();
  const path = useRoutePath();
  const { active } = routeInfo(path);
  const compact = useCompact();
  const [fieldList] = useWorkspaceState("fieldListVisible", false);
  const layout = layoutFor(path, fieldList);
  const [expanded, expand] = useWorkspaceState("rail/expanded", false);
  const [settings, openSettings] = useState(false);
  const action = expanded ? "收合側欄" : "展開側欄";
  function toggleRail() {
    expand((previous) => !previous);
  }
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
        <motion.header
          layoutRoot
          className="masthead"
          data-layout={layout}
          data-expanded={(!compact && expanded) || undefined}
          data-field={active === "/dashboard" || undefined}
          data-overview={analysis || undefined}
          data-replay={path === "/history" || undefined}
        >
          <div className="app-bar">
            {compact ? (
              <>
                <div id="header-back" />
                <div id="header-title" />
                <div id="header-actions" />
                <div className="app-location" data-menu-edge="bottom">
                  <SiteSwitcher settings={() => openSettings(true)} />
                </div>
              </>
            ) : (
              <div className="rail" data-menu-edge="right">
                <div className="rail-top">
                  <div className="app-location">
                    <SiteSwitcher />
                  </div>
                  <button
                    className="rail-toggle header-tool"
                    type="button"
                    aria-label={action}
                    aria-controls="desktop-menu"
                    data-hint={action}
                    aria-expanded={expanded}
                    onClick={toggleRail}
                  >
                    {expanded ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
                  </button>
                </div>
                <DesktopMenu active={active} pending={pending} />
                <HeaderTools path={path} logout={logout} />
              </div>
            )}
            {compact && <Account logout={logout} open={settings} onOpenChange={openSettings} />}
          </div>
        </motion.header>
      )}
      {compact && area !== "home" && (
        <nav className="tab-bar" aria-label={analysis ? "總覽導覽" : "作業捷徑"}>
          {(analysis ? dashboard : daily).map((item) => (
            <NavItem key={item.to} item={item} active={active} tabs />
          ))}
          {!analysis && <MobileMenu active={active} pending={pending} />}
        </nav>
      )}
    </>
  );
}
