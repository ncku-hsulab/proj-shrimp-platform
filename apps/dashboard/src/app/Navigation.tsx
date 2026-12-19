import { Link, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import {
  Activity,
  ArrowLeftRight,
  BookOpen,
  ChartNoAxesCombined,
  ClipboardList,
  NotebookTabs,
  Dna,
  ExternalLink,
  MapPinned,
  Ellipsis,
  Plus,
  RefreshCcw,
  Shrimp,
  SquareArrowOutUpRight,
  UserRound,
} from "lucide-react";
import { motion } from "motion/react";
import { Button, Dialog } from "@ui";
import { InstallApp } from "./pwa";
import { useApp } from "./context";
import { sites, writable } from "@/lib/farm";
import { formatTime } from "@/lib/time";
import "@/styles/navigation.css";

const nav = [
  { to: "/", label: "場域總覽", short: "場域", Icon: MapPinned },
  { to: "/records", label: "作業紀錄", short: "紀錄", Icon: ClipboardList },
  { to: "/logbook", label: "場務交班", short: "場務", Icon: NotebookTabs },
  { to: "/batches", label: "批次追溯", short: "批次", Icon: Dna },
  { to: "/transfers", label: "跨場交接", short: "交接", Icon: ArrowLeftRight },
  { to: "/breeding", label: "種蝦與繁殖", short: "種蝦", Icon: Shrimp },
  { to: "/reports", label: "池期報表", short: "報表", Icon: ChartNoAxesCombined },
] as const;

export function Navigation({ logout, updating }: { logout: () => void; updating: boolean }) {
  const { client, user, board, selected, site, edit } = useApp();
  const current = useRouterState({ select: (s) => s.location.pathname });
  const active = current === "/month" ? "/reports" : current === "/history" ? "/" : current;
  const [profile, setProfile] = useState(false);
  const [menu, setMenu] = useState(false);
  const pending = board.shipments.filter((s) => s.received === undefined).length;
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
        title={label}
        activeOptions={{ exact: true }}
        className={"nav-link" + (selected ? " active" : "")}
        onClick={() => setMenu(false)}
      >
        {selected && mode !== "menu" && (
          <motion.span
            layoutId={"nav-" + mode}
            className="nav-current"
            transition={{ type: "spring", stiffness: 440, damping: 38 }}
          />
        )}
        <Icon size={mode === "rail" ? 22 : 23} />
        <span>{mode === "tabs" ? short : label}</span>
        {to === "/transfers" && pending > 0 && (
          <span className="count" aria-label={pending + " 筆待簽收"}>
            {pending}
          </span>
        )}
      </Link>
    );
  }
  const mobileTabs = [nav[0], nav[1], nav[2]];
  const moreActive = !mobileTabs.some(({ to }) => to === active);
  return (
    <>
      <a className="skip-link" href="#content">
        跳到主要內容
      </a>
      <header className="masthead">
        <Link className="logo" to="/" aria-label="草蝦場務首頁" title="草蝦場務">
          <img src="/brand.svg" width="44" height="44" alt="" />
          <span>草蝦場務</span>
        </Link>
        <nav aria-label="主導覽" className="rail-nav">
          {nav.map((item) => navItem(item, "rail"))}
        </nav>
        <div className="account-area">
          <button
            className="sync-key"
            type="button"
            onClick={() => void client.invalidateQueries()}
            aria-label="重新同步資料"
            title="重新同步資料"
          >
            <RefreshCcw className={updating ? "spin" : undefined} size={18} />
          </button>
          <button
            className="account"
            type="button"
            onClick={() => setProfile(true)}
            title={user.name}
            aria-label={user.demo ? "示範資料 · 帳號與資料來源" : "帳號與資料來源"}
          >
            <span className="avatar">
              <UserRound size={19} />
            </span>
            {user.demo && <span>示範資料</span>}
          </button>
        </div>
      </header>
      <nav className="tab-bar" aria-label="行動導覽">
        {navItem(nav[0], "tabs")}
        {navItem(nav[1], "tabs")}
        {writable(user, site) && current !== "/history" ? (
          <button
            type="button"
            className="quick-entry"
            aria-label="快速新增池位紀錄"
            onClick={() => edit({ pond: selected })}
          >
            <Plus size={25} />
          </button>
        ) : (
          navItem(nav[6], "tabs")
        )}
        {navItem(nav[2], "tabs")}
        <button
          type="button"
          className={"nav-link more-tab" + (moreActive ? " active" : "")}
          aria-label={"更多" + (pending ? " " + pending + " 筆待簽收" : "") + "，開啟導覽"}
          onClick={() => setMenu(true)}
        >
          <Ellipsis size={23} />
          <span>更多</span>
          {pending > 0 && (
            <span className="count" aria-label={pending + " 筆待簽收"}>
              {pending}
            </span>
          )}
        </button>
      </nav>
      <Dialog title="場務導覽" open={menu} onOpenChange={setMenu}>
        <nav className="drawer-nav">{menu && nav.map((item) => navItem(item, "menu"))}</nav>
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
