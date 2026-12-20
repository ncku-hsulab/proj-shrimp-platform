import { useSyncExternalStore } from "react";
import "./startup.css";

const subscribe = () => () => {};
const onClient = () => true;
const inShell = () => false;
const phases = ["正在啟動草蝦場務", "正在確認登入狀態", "正在讀取池位與批次"];

// The SPA shell paints before the client bundle runs. Show actual milestones
// instead of guessing how many bytes the browser has already downloaded.
export function Startup({ board = false, paused }: { board?: boolean; paused: boolean }) {
  const hydrated = useSyncExternalStore(subscribe, onClient, inShell);
  const step = !hydrated ? 0 : board ? 2 : 1;
  const offline = hydrated && paused;
  return (
    <main className="startup">
      <img src="/brand.svg" width="52" height="52" alt="" />
      <div className="startup-track" aria-hidden="true">
        {phases.map((label, index) => (
          <span
            key={label}
            data-complete={index < step}
            data-current={!offline && index === step}
          />
        ))}
      </div>
      <output aria-live="polite">{offline ? "等待網路連線" : phases[step]}</output>
      {/* A native link remains usable even when the entry script failed. */}
      <a href="?" className="startup-retry">
        重新載入
      </a>
    </main>
  );
}
