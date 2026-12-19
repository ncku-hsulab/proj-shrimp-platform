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
  Menu,
  RefreshCcw,
  Shrimp,
  SquareArrowOutUpRight,
  UserRound,
} from "lucide-react";
import { motion } from "motion/react";
import { Button, Dialog } from "@ui";
import { useApp } from "./context";
import { sites } from "@/lib/farm";
import { formatTime } from "@/lib/time";

const nav = [
  { to: "/", label: "場域總覽", Icon: MapPinned },
  { to: "/records", label: "作業紀錄", Icon: ClipboardList },
  { to: "/logbook", label: "場務交班", Icon: NotebookTabs },
  { to: "/batches", label: "批次追溯", Icon: Dna },
  { to: "/transfers", label: "跨場交接", Icon: ArrowLeftRight },
  { to: "/breeding", label: "種蝦與繁殖", Icon: Shrimp },
  { to: "/reports", label: "池期報表", Icon: ChartNoAxesCombined },
] as const;

export function Navigation({ logout, updating }: { logout: () => void; updating: boolean }) {
  const { client, user, board } = useApp();
  const current = useRouterState({ select: (s) => s.location.pathname });
  const active = current === "/month" ? "/reports" : current;
  const [profile, setProfile] = useState(false);
  const [menu, setMenu] = useState(false);
  const pending = board.shipments.filter((s) => s.received === undefined).length;
  const items = nav.map(({ to, label, Icon }) => (
    <Link
      key={to}
      to={to}
      activeOptions={{ exact: true }}
      className={"nav-link" + (active === to ? " active" : "")}
      onClick={() => setMenu(false)}
    >
      <Icon size={17} />
      <span>{label}</span>
      {to === "/transfers" && pending > 0 && (
        <span className="count" aria-label={pending + " 筆待簽收"}>
          {pending}
        </span>
      )}
      {active === to && (
        <motion.span
          layoutId={menu ? "nav-mobile" : "nav"}
          className="nav-current"
          transition={{ duration: 0.19 }}
        />
      )}
    </Link>
  ));
  return (
    <>
      <a className="skip-link" href="#content">
        跳到主要內容
      </a>
      <header className="masthead">
        <div className="mast-inner">
          <Button
            className="icon-btn nav-toggle"
            variant="ghost"
            aria-label="開啟導覽"
            onClick={() => setMenu(true)}
          >
            <Menu size={22} />
          </Button>
          <Link className="logo" to="/">
            <img src="/brand.svg" width="41" height="41" alt="" />
            <span>
              草蝦場務<small>NCKU AQUACULTURE</small>
            </span>
          </Link>
          <nav aria-label="主導覽">{items}</nav>
          <div className="account-area">
            <button
              className="sync-key"
              type="button"
              onClick={() => void client.invalidateQueries()}
              aria-label="重新同步資料"
              title={`更新於 ${formatTime(board.now)}`}
            >
              <RefreshCcw className={updating ? "spin" : undefined} size={15} />
            </button>
            <button
              type="button"
              className="account"
              onClick={() => setProfile(true)}
              aria-label={user.demo ? "示範資料 · 帳號與資料來源" : "帳號與資料來源"}
            >
              {user.demo && <span>示範資料</span>}
              <span className="avatar">
                <UserRound size={17} />
              </span>
            </button>
          </div>
        </div>
      </header>
      <Dialog title="場務導覽" open={menu} onOpenChange={setMenu}>
        <nav className="drawer-nav">{menu && items}</nav>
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
