import { useRouterState } from "@tanstack/react-router";
import { Fragment, useLayoutEffect, useRef, type ReactNode } from "react";
import { useApp } from "../context";
import { routeInfo } from "./destinations";
import { direction, finishMotion } from "./transition";
import "./routing.css";

// Follow committed matches only. Loading a new chunk must not change the old chrome.
export function useRoutePath() {
  return useRouterState({ select: (s) => s.matches.at(-1)?.pathname ?? s.location.pathname });
}
export function RouteFrame({ children }: { children: ReactNode }) {
  const path = useRoutePath();
  const { site } = useApp();
  const paper = useRouterState({
    select: (s) => {
      const search = s.matches.at(-1)?.search;
      return search && "paper" in search ? search.paper : undefined;
    },
  });
  const ref = useRef<HTMLElement>(null);
  const previous = useRef({ pathname: path, search: { paper } });
  useLayoutEffect(() => {
    const page = ref.current;
    const next = { pathname: path, search: { paper } };
    const move = direction(previous.current, next);
    const from = previous.current;
    previous.current = next;
    if (!page || !move) return;
    finishMotion(from, next);
    if (document.activeElement === document.body) page.focus({ preventScroll: true });
    if (
      typeof document.startViewTransition === "function" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const offset = move === "peer" ? "0 8px" : move === "advance" ? "24px 0" : "-20px 0";
    const anim = page.animate(
      [
        { opacity: 0.36, translate: offset },
        { opacity: 1, translate: "0 0" },
      ],
      { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" },
    );
    return () => anim.cancel();
  }, [path, paper]);
  return (
    <main ref={ref} className="page" id="content" data-area={routeInfo(path).area} tabIndex={-1}>
      <Fragment key={site}>{children}</Fragment>
    </main>
  );
}
