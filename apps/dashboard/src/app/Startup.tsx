import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import "./startup.css";

const subscribe = () => () => {};
const onClient = () => true;
const inShell = () => false;
const phases = ["正在啟動草蝦場務", "正在確認登入狀態", "正在讀取池位與批次", "場務已就緒"];
const labels = ["草蝦場務介面", "登入狀態", "池位與養殖批次", "場務已就緒"];
const ready = phases.length - 1;
const exit = ready + 1;
const finished = exit + 1;

function dwell(frame: number) {
  if (frame === 0) return Math.max(0, 390 - performance.now());
  if (frame === ready) return 560;
  if (frame === exit) return 230;
  return 410;
}

// A fresh tab or explicit reload gets the full introduction. A second deep
// link in the same tab should follow the network without replaying it.
const visitedKey = "field.started";
function returning() {
  try {
    if (localStorage.getItem("shrimp.skipIntro") === "1") return true;
    const entry = performance.getEntriesByType("navigation")[0] as
      | PerformanceNavigationTiming
      | undefined;
    return entry?.type !== "reload" && sessionStorage.getItem(visitedKey) === "1";
  } catch {
    return false;
  }
}

// Account and board queries run while the milestones play.
// A slow request holds the cursor. Fast responses queue up in their original order.
function usePlayback(target: number, paused: boolean) {
  const reduced = useReducedMotion();
  const [frame, setFrame] = useState(0);
  const [warm] = useState(returning);
  const [pondLink] = useState(
    () => typeof window !== "undefined" && /^\/p\/[^/]+\/[^/]+\/?$/.test(window.location.pathname),
  );
  const skip = warm || reduced || pondLink;
  const done = target === finished && (skip || frame === finished);
  useEffect(() => {
    if (!done || warm) return;
    try {
      sessionStorage.setItem(visitedKey, "1");
    } catch {
      /* Private storage may be unavailable. */
    }
  }, [done, warm]);
  useEffect(() => {
    if (skip || frame >= target) return;
    const timer = window.setTimeout(() => setFrame(frame + 1), paused ? 0 : dwell(frame));
    return () => window.clearTimeout(timer);
  }, [frame, target, paused, skip]);
  return skip ? target : Math.min(frame, target);
}

function Tick() {
  const reduced = useReducedMotion();
  return (
    <svg viewBox="0 0 20 20" fill="none" width="20" height="20">
      <motion.path
        d="M4.5 10.5 8.2 14 15.5 6"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={reduced ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.21 }}
      />
    </svg>
  );
}

export function Startup({
  session,
  paused,
  children,
}: {
  session: boolean;
  paused: boolean;
  children: ReactNode;
}) {
  const hydrated = useSyncExternalStore(subscribe, onClient, inShell);
  const target = !hydrated ? 0 : !session ? 1 : !children ? 2 : finished;
  const offline = hydrated && paused && !children;
  const frame = usePlayback(target, offline);
  const done = frame === finished;
  const step = Math.min(frame, ready);
  return (
    <>
      {!done && (
        <div className="startup" data-exit={frame > ready} inert={frame > ready}>
          <img src="/brand.svg" width="52" height="52" alt="" />
          <div className="startup-window" aria-hidden="true">
            <ol style={{ transform: "translateY(" + ((1 - step) * 100) / labels.length + "%)" }}>
              {labels.map((label, i) => {
                const active = i === step;
                const checked = i < step || (active && i === ready);
                return (
                  <li key={label} data-active={active} data-done={checked}>
                    <span className="startup-mark">
                      {checked ? <Tick /> : active && offline ? "Ⅱ" : null}
                    </span>
                    {active && offline ? "等待網路連線" : label}
                  </li>
                );
              })}
            </ol>
          </div>
          <output className="sr-only" aria-live="polite">
            {offline ? "等待網路連線" : phases[step]}
          </output>
          <a href="?" className="startup-retry">
            重新載入
          </a>
        </div>
      )}
      {frame >= exit && children}
    </>
  );
}
