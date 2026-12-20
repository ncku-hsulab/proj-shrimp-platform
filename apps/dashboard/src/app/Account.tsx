import { useState } from "react";
import { Activity, BookOpen, ExternalLink, SquareArrowOutUpRight, UserRound } from "lucide-react";
import { Button, Dialog } from "@ui";
import { sites } from "@/lib/farm";
import { formatTime } from "@/lib/time";
import { Appearance } from "./Appearance";
import { InstallApp } from "./pwa";
import { useApp } from "./context";

export function Account({ logout }: { logout: () => void }) {
  const { board, user } = useApp();
  const [profile, setProfile] = useState(false);
  const accountName = user.demo ? "示範資料" : user.name;
  const profileButton = (
    <button
      className="account"
      type="button"
      onClick={() => {
        setProfile(true);
      }}
      title={accountName + " · 帳號與外觀"}
      aria-label={accountName + " · 帳號與資料來源"}
    >
      <span className="avatar">
        <UserRound size={17} />
      </span>
      <span className="account-name">{accountName}</span>
    </button>
  );
  return (
    <>
      {profileButton}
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
