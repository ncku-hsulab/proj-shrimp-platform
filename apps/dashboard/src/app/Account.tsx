import { useState } from "react";
import { UserRound, BookOpen, ExternalLink, SquareArrowOutUpRight, Settings2 } from "lucide-react";
import { Button, Dialog, DialogTextSettings, Segments } from "@ui";
import { sites } from "@/lib/farm";
import { formatTime } from "@/lib/time";
import { NotesPreference } from "@/components/Annotate";
import { Appearance } from "./Appearance";
import { InstallApp } from "./pwa";
import "./account.css";
import { useApp } from "./context";

function IntroPreference() {
  const [skip, setSkip] = useState(() => {
    try {
      return localStorage.getItem("shrimp.skipIntro") === "1";
    } catch {
      return false;
    }
  });
  const [error, fail] = useState(false);
  return (
    <>
      <div className="setting-line">
        <span>開場動畫</span>
        <Segments
          name="開場動畫"
          value={skip ? "skip" : "show"}
          items={[
            { value: "show", label: "播放" },
            { value: "skip", label: "略過" },
          ]}
          choose={(value) => {
            try {
              localStorage.setItem("shrimp.skipIntro", value === "skip" ? "1" : "0");
              setSkip(value === "skip");
              fail(false);
            } catch {
              fail(true);
            }
          }}
        />
      </div>
      {error && <output>瀏覽器無法儲存這項偏好。</output>}
    </>
  );
}
type Props = {
  logout: () => void;
  // The phone bar opens settings from the site menu, without a second button.
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};
export function Account({ logout, open, onOpenChange }: Props) {
  const { board, user, site } = useApp();
  const [local, setLocal] = useState(false);
  const profile = open ?? local;
  const setProfile = onOpenChange ?? setLocal;
  const accountName = user.demo ? "示範資料" : user.name;
  const profileButton = (
    <button
      className="account header-tool"
      type="button"
      onClick={() => {
        setProfile(true);
      }}
      data-hint="設定與帳號"
      aria-label={accountName + " · 帳號與資料來源"}
    >
      <Settings2 size={19} aria-hidden />
    </button>
  );
  return (
    <>
      {open === undefined && profileButton}
      <Dialog
        title="設定"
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
        <div className="preferences">
          <div className="account-summary">
            <UserRound size={20} aria-hidden />
            <div>
              <h3>{user.name}</h3>
              <p>
                {sites[site]} ·{" "}
                {user.role === "viewer"
                  ? "唯讀權限"
                  : user.site
                    ? sites[user.site] + "可登記"
                    : "兩場皆可登記"}
              </p>
            </div>
          </div>
          <section aria-label="顯示與操作">
            <div className="setting-line appearance">
              <span>顯示外觀</span>
              <Appearance />
            </div>
            <div className="setting-line">
              <span>表單字級</span>
              <DialogTextSettings />
            </div>
            <IntroPreference />
            <NotesPreference />
          </section>
          <section className="account-source">
            <h3>{user.demo ? "本機示範資料" : "場務資料"}</h3>
            {user.demo && <p>數字與眼標皆為模擬資料，操作只會儲存在示範資料庫。</p>}
            <p>
              版本 {board.revision} · {formatTime(board.now)} 更新（台北）
            </p>
          </section>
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
