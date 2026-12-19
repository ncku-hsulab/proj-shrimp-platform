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
  ScanLine,
  PanelLeft,
  ChevronRight,
  ExternalLink,
  MapPinned,
  Ellipsis,
  Shrimp,
  SquareArrowOutUpRight,
  UserRound,
} from "lucide-react";
import { motion } from "motion/react";
import { Button, Dialog } from "@ui";
import { Appearance } from "./Appearance";
import { InstallApp } from "./pwa";
import { useApp } from "./context";
import { sites } from "@/lib/farm";
import { formatTime } from "@/lib/time";
import "@/styles/navigation.css";

const tabBounce = { scale: [0.86, 1.06, 1] };
const tabRest = { scale: 1 };
const nav = [
  { to: "/", label: "場域總覽", short: "場域", Icon: MapPinned },
  { to: "/records", label: "作業紀錄", short: "紀錄", Icon: ClipboardList },
  { to: "/logbook", label: "場務交班", short: "場務", Icon: NotebookTabs },
  { to: "/batches", label: "批次追溯", short: "批次", Icon: Dna },
  { to: "/transfers", label: "跨場交接", short: "交接", Icon: ArrowLeftRight },
  { to: "/breeding", label: "種蝦與繁殖", short: "種蝦", Icon: Shrimp },
  { to: "/reports", label: "池期報表", short: "報表", Icon: ChartNoAxesCombined },
  { to: "/paper", label: "紙單作業", short: "紙單", Icon: ScanLine },
] as const;

export function Navigation({ logout }: { logout: () => void }) {
  const { user, board } = useApp();
  const current = useRouterState({ select: (s) => s.location.pathname });
  const active = current === "/month" ? "/reports" : current === "/history" ? "/" : current;
  const [profile, setProfile] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    function close(e: Event) {
      if (e.target instanceof Element && !e.target.closest(".panel-trigger,.rail-nav"))
        setExpanded(false);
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
  const [menu, setMenu] = useState(false);
  const pending = board.shipments.filter((s) => s.received === undefined).length;
  const currentTitle =
    current === "/history"
      ? "場域回看"
      : current === "/month"
        ? "月結報表"
        : nav.find((item) => item.to === active)?.label;
  const available = nav.filter(
    (item) => item.to !== "/paper" || user.role === "operator" || user.role === "admin",
  );
  function navItem(item: (typeof nav)[number], mode: "rail" | "tabs" | "menu") {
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
        className={"nav-link" + (selected ? " active" : "")}
        onClick={() => {
          setMenu(false);
          setExpanded(false);
        }}
      >
        {selected && mode !== "menu" && (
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
  const mobileTabs: readonly (typeof nav)[number][] = [
    nav[0],
    nav[1],
    available.includes(nav[7]) ? nav[7] : nav[6],
    nav[2],
  ];
  const moreActive = !mobileTabs.some(({ to }) => to === active);
  return (
    <>
      <a className="skip-link" href="#content">
        跳到主要內容
      </a>
      <header className="masthead" data-field={current === "/" || undefined}>
        <button
          aria-label={expanded ? "收合導覽" : "展開導覽"}
          type="button"
          className="panel-trigger"
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
        >
          <PanelLeft size={17} />
        </button>
        <Link className="logo" to="/" aria-label="草蝦場務首頁" title="草蝦場務">
          <span className="brand-mark">
            <img src="/brand.svg" width="21" height="21" alt="" />
          </span>
          <span>草蝦場務</span>
        </Link>
        {current === "/" && <div id="handheld-title" />}
        {currentTitle && (
          <span className="path-title">
            <ChevronRight size={13} />
            {currentTitle}
          </span>
        )}
        <nav aria-label="主導覽" className="rail-nav" data-wide={expanded || undefined}>
          {[nav[0], nav[1], nav[7], nav[2], nav[3], nav[4], nav[5], nav[6]]
            .filter((item) => available.includes(item))
            .map((item) => navItem(item, "rail"))}
        </nav>
        <div className="account-area">
          {current !== "/" && current !== "/paper" && available.includes(nav[7]) && (
            <Link to="/paper" className="paper-launch" aria-label="列印與掃描紙單">
              <ScanLine size={16} />
              <span>列印與掃描</span>
            </Link>
          )}
          <button
            className="account"
            type="button"
            onClick={() => setProfile(true)}
            title={user.name}
            aria-label={(user.demo ? "示範資料" : user.name) + " · 帳號與資料來源"}
          >
            <span className="avatar">
              <UserRound size={15} />
            </span>
            <span>{user.demo ? "示範資料" : user.name}</span>
          </button>
        </div>
      </header>
      <nav className="tab-bar" aria-label="行動導覽">
        {mobileTabs.map((item) => navItem(item, "tabs"))}
        <button
          type="button"
          className={"nav-link more-tab" + (moreActive ? " active" : "")}
          aria-label={"更多" + (pending ? " " + pending + " 筆待簽收" : "") + "，開啟導覽"}
          onClick={() => setMenu(true)}
        >
          {moreActive && (
            <motion.span
              className="nav-current"
              layoutId="nav-tabs"
              transition={{ type: "spring", stiffness: 440, damping: 38 }}
            />
          )}
          <Ellipsis size={23} />
          <span>更多</span>
          {pending > 0 && (
            <span className="count" aria-label={pending + " 筆待簽收"}>
              {pending}
            </span>
          )}
        </button>
      </nav>
      <Dialog title="更多作業" open={menu} onOpenChange={setMenu}>
        <nav className="drawer-nav">
          {menu &&
            available
              .filter((item) => !mobileTabs.includes(item))
              .map((item) => navItem(item, "menu"))}
        </nav>
      </Dialog>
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
