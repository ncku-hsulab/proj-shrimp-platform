import { routeInfo } from "./destinations";

type Page = { pathname: string; search: Record<string, unknown> };

export function direction(from: Page, to: Page) {
  if (from.pathname.startsWith("/stages/") && to.pathname.startsWith("/stages/")) return false;
  const depth = (p: Page) => routeInfo(p.pathname).depth + (p.search.paper ? 1 : 0);
  const shift = depth(to) - depth(from);
  if (shift > 0) return "advance";
  if (shift < 0) return "return";
  if (from.pathname !== to.pathname || from.search.paper !== to.search.paper) return "peer";
  return false;
}

// Mark only the visible launcher and its destination. Other links can point
// to the same page, e.g. a navigation shortcut or an offscreen step.
function mark(page: Page, other: Page) {
  document.querySelectorAll("[data-carry]").forEach((node) => node.removeAttribute("data-carry"));
  if (page.pathname === other.pathname) return false;
  const launcher = direction(page, other) === "advance";
  const key = launcher ? other.pathname : page.pathname;
  const targets = document.querySelectorAll<HTMLElement>("main [data-journey]");
  for (const node of targets) {
    if (node.dataset.journey !== key) continue;
    if (node.closest("[inert]") || !node.getClientRects().length) continue;
    if (launcher) {
      const box = (node.closest("a,button") || node).getBoundingClientRect();
      if (box.bottom <= 0 || box.top >= innerHeight || box.right <= 0 || box.left >= innerWidth)
        continue;
      const inset = [box.top, innerWidth - box.right, innerHeight - box.bottom, box.left].map(
        (x) => Math.max(0, Math.round(x)) + "px",
      );
      document.documentElement.style.setProperty(
        "--route-rect",
        "inset(" + inset.join(" ") + " round 21px)",
      );
    }

    node.setAttribute("data-carry", "");
    return launcher;
  }
  return false;
}
export function finishMotion(from: Page, to: Page) {
  const move = direction(from, to);
  if (move === "advance" || move === "return") mark(to, from);
}

export const routeMotion = {
  types: ({ fromLocation: from, toLocation: to }: { fromLocation?: Page; toLocation: Page }) => {
    if (!from || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    const move = direction(from, to);
    if (!move) return false;
    document.documentElement.style.removeProperty("--route-rect");
    const result: string[] = [move];
    const workflow = (p: Page) =>
      p.pathname === "/work" ||
      p.pathname.startsWith("/stages/") ||
      p.pathname.startsWith("/tasks/");
    if (move !== "peer" && workflow(from) && workflow(to) && from.pathname !== to.pathname)
      result.push("flow-step");
    if (move !== "peer" && mark(from, to)) result.push("open-node");
    return result;
  },
};
