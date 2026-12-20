import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Activity,
  ArrowLeftRight,
  BookOpen,
  ChartNoAxesCombined,
  ClipboardList,
  NotebookTabs,
  Dna,
  Workflow,
  PanelLeft,
  ExternalLink,
  MapPinned,
  CalendarRange,
  ChartSpline,
  NotebookPen,
  Shrimp,
  Wheat,
  SquareArrowOutUpRight,
  UserRound,
} from "lucide-react";
import { motion } from "motion/react";
import { Button, Dialog } from "@ui";
import { useCompact } from "@/hooks/useCompact";
import { LocationSwitch } from "./LocationSwitch";
import { Appearance } from "./Appearance";
import { InstallApp } from "./pwa";
import { useApp } from "./context";
import { sites } from "@/lib/farm";
import { formatTime } from "@/lib/time";
import "@/styles/navigation.css";

const tabBounce = { scale: [0.86, 1.06, 1] };
const tabRest = { scale: 1 };

const operations = [
  { to: "/", label: "作業流程", short: "流程", Icon: Workflow },
  { to: "/records", label: "作業紀錄", short: "紀錄", Icon: ClipboardList },
  { to: "/journal", label: "月記", short: "月記", Icon: NotebookPen },
  { to: "/logbook", label: "場務交班", short: "場務", Icon: NotebookTabs },
  { to: "/transfers", label: "跨場交接", short: "交接", Icon: ArrowLeftRight },
  { to: "/breeding", label: "種蝦與繁殖", short: "種蝦", Icon: Shrimp },
  { to: "/materials", label: "餌料與添加劑", short: "品項", Icon: Wheat },
] as const;
const dashboard = [
  { to: "/dashboard", label: "場域總覽", short: "場域", Icon: MapPinned },
  { to: "/analysis", label: "育成分析", short: "分析", Icon: ChartSpline },
  { to: "/reports", label: "池期報表", short: "池期", Icon: ChartNoAxesCombined },
  { to: "/month", label: "全場月報", short: "月報", Icon: CalendarRange },
  { to: "/batches", label: "批次追溯", short: "批次", Icon: Dna },
] as const;
const nav = [...operations, ...dashboard];
export function Modes({ analysis }: { analysis: boolean }) {
  return (
    <nav aria-label="工作模式" className="workspace-modes">
      {(["/", "/dashboard"] as const).map((to) => {
        const active = (to === "/dashboard") === analysis;
        return (
          <Link
            key={to}
            to={to}
            data-selected={active || undefined}
            aria-current={active ? "page" : undefined}
            activeOptions={{ exact: true }}
          >
            {active && (
              <motion.span
                className="mode-slider"
                layoutId="mode-slider"
                transition={{ type: "spring", stiffness: 460, damping: 38 }}
              />
            )}
            {to === "/" ? "作業" : "總覽"}
          </Link>
        );
      })}
    </nav>
  );
}

export function Navigation({ logout }: { logout: () => void }) {
  const { user, board, site } = useApp();
  const compact = useCompact();
  const current = useRouterState({ select: (s) => s.location.pathname });
  const active =
    current === "/history"
      ? "/dashboard"
      : current.startsWith("/tasks/") || current === "/paper"
        ? "/"
        : current;
  const analysis = dashboard.some((item) => item.to === active);
  const [profile, setProfile] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    function close(e: Event) {
      if (e.target instanceof Element && !e.target.closest(".rail-shell")) setExpanded(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setExpanded(false);
        document.querySelector<HTMLButtonElement>(".panel-trigger")?.focus();
      }
    }
    window.addEventListener("focusin", close);
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("focusin", close);
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", escape);
    };
  }, [expanded]);

  const pending = board.shipments.filter(
    (s) => s.target === site && s.received === undefined,
  ).length;
  const available = nav.filter((item) => item.to !== "/breeding" || site === "annan");
  function navItem(item: (typeof nav)[number], mode: "rail" | "tabs") {
    const { to, label, Icon, short } = item;
    const selected = active === to;
    return (
      <Link
        key={to}
        to={to}
        aria-label={
          to === "/transfers" && pending > 0 ? label + " " + pending + " 筆待簽收" : label
        }
        data-label={label}
        activeOptions={{ exact: true }}
        className={
          "nav-link" + (selected ? " active" : "") + (to === "/" ? " workflow-launch" : "")
        }
        onClick={() => {
          setExpanded(false);
        }}
      >
        {selected && (
          <motion.span
            layoutId={"nav-" + mode}
            className="nav-current"
            transition={{ type: "spring", stiffness: 440, damping: 38 }}
          />
        )}
        <motion.span
          className="nav-symbol"
          aria-hidden="true"
          initial={false}
          animate={selected && mode === "tabs" ? tabBounce : tabRest}
          transition={{ duration: 0.24, ease: "easeOut" }}
        >
          <Icon size={mode === "rail" ? 18 : 21} />
        </motion.span>
        <span className="nav-text">{mode === "tabs" ? short : label}</span>
        {to === "/transfers" && pending > 0 && (
          <span className="count" aria-label={pending + " 筆待簽收"}>
            {pending}
          </span>
        )}
      </Link>
    );
  }
  const accountName = user.demo ? "示範資料" : user.name;
  const profileButton = (
    <button
      className="account"
      type="button"
      onClick={() => {
        setExpanded(false);
        setProfile(true);
      }}
      title={accountName + " · 帳號與外觀"}
      aria-label={accountName + " · 帳號與資料來源"}
    >
      <span className="avatar">
        <UserRound size={17} />
      </span>
      <span className="account-name">{accountName}</span>
      {user.demo && <small aria-hidden="true">示範</small>}
    </button>
  );
  return (
    <>
      <a className="skip-link" href="#content">
        跳到主要內容
      </a>
      <header
        className="masthead"
        data-field={active === "/dashboard" || undefined}
        data-overview={analysis || undefined}
        data-replay={current === "/history" || undefined}
      >
        <div className="rail-shell" data-expanded={expanded || undefined}>
          <LocationSwitch collapse={() => setExpanded(false)} />
          {compact && current !== "/history" && <Modes analysis={analysis} />}
          <div id="handheld-title" />
          <button
            aria-label={expanded ? "收合導覽" : "展開導覽"}
            type="button"
            className="panel-trigger"
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
            aria-controls="primary-nav"
          >
            <PanelLeft size={19} />
            <span>導覽</span>
          </button>
          <nav
            id="primary-nav"
            aria-label="主導覽"
            className="rail-nav"
            data-wide={expanded || undefined}
          >
            {available.map((item) => navItem(item, "rail"))}
          </nav>
          {profileButton}
          {user.demo && (
            <small className="rail-demo" aria-hidden="true">
              示範
            </small>
          )}
        </div>
      </header>
      {analysis && (
        <nav className="tab-bar" aria-label="總覽導覽">
          {dashboard.map((item) => navItem(item, "tabs"))}
        </nav>
      )}
      <Dialog
        title={user.name}
        description={
          user.role === "viewer"
            ? "唯讀權限"
            : user.site
              ? sites[user.site] + "可登記"
              : "兩場皆可登記"
        }
        open={profile}
        onOpenChange={setProfile}
        footer={
          <>
            {!user.demo && <Button onClick={logout}>登出</Button>}
            <Button variant="primary" onClick={() => setProfile(false)}>
              完成
            </Button>
          </>
        }
      >
        <div className="stack">
          <h3>
            <Activity size={17} /> {user.demo ? "本機示範資料" : "已登入場務系統"}
          </h3>
          <p>
            {user.demo
              ? "所有數字與眼標皆為合成，操作會儲存在獨立的本機資料庫。未連線至場方正式系統。"
              : "跨場查詢可追溯至原始登記人。離開共用設備前請登出。"}
          </p>
          <p className="muted">
            資料版本 {board.revision}　更新於 {formatTime(board.now)}（台北）
          </p>
          <div className="split appearance">
            <span>顯示外觀</span>
            <Appearance />
          </div>
          <InstallApp />
          <div className="help-links">
            <a
              href="https://github.com/ncku-hsulab/proj-shrimp-platform/blob/main/docs/guide.md"
              target="_blank"
              rel="noreferrer"
            >
              <BookOpen size={16} /> 操作手冊 <SquareArrowOutUpRight size={14} />
            </a>
            <a
              href="https://github.com/ncku-hsulab/proj-shrimp-platform/blob/main/docs/workflows.md"
              target="_blank"
              rel="noreferrer"
            >
              流程核對表 <ExternalLink size={14} />
            </a>
          </div>
        </div>
      </Dialog>
    </>
  );
}
