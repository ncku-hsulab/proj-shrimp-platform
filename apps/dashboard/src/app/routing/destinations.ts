import {
  ArrowLeftRight,
  CalendarRange,
  ChartNoAxesCombined,
  ChartSpline,
  ClipboardList,
  Dna,
  ListChecks,
  MapPinned,
  NotebookPen,
  NotebookTabs,
  Shrimp,
  SlidersHorizontal,
  TextQuote,
  Wheat,
  Workflow,
} from "lucide-react";
import type { Site } from "@/api/client";

export const daily = [
  { to: "/work", label: "作業流程", short: "流程", Icon: Workflow },
  { to: "/ponds", label: "依池登記", short: "依池", Icon: ListChecks },
  { to: "/records", label: "作業紀錄", short: "紀錄", Icon: ClipboardList },
  { to: "/journal", label: "月記", Icon: NotebookPen },
] as const;
export const handoffs = [
  { to: "/logbook", label: "場務交班", Icon: NotebookTabs },
  { to: "/transfers", label: "跨場交接", Icon: ArrowLeftRight },
] as const;
const catalog = [
  { to: "/materials", label: "餌料與添加劑", Icon: Wheat },
  { to: "/phrases", label: "處置快捷語", Icon: TextQuote },
  { to: "/families", label: "家系與批次", Icon: Dna },
  {
    to: "/tasks/$stage/$task",
    params: { stage: "field", task: "lifecycle" },
    label: "池位管理",
    Icon: SlidersHorizontal,
  },
  { to: "/breeding", label: "種蝦與繁殖", Icon: Shrimp },
] as const;
export const masters = (site: Site) =>
  catalog.filter((i) => i.to !== "/breeding" || site === "annan");

export const dashboard = [
  { to: "/dashboard", label: "場域總覽", short: "場域", Icon: MapPinned },
  { to: "/analysis", label: "育成分析", short: "分析", Icon: ChartSpline },
  { to: "/reports", label: "池期報表", short: "池期", Icon: ChartNoAxesCombined },
  { to: "/month", label: "全場月報", short: "月報", Icon: CalendarRange },
  { to: "/batches", label: "批次追溯", short: "批次", Icon: Dna },
] as const;
export type Destination = (
  | typeof daily
  | typeof handoffs
  | typeof catalog
  | typeof dashboard
)[number];

export function destinationPath(item: Destination) {
  return "params" in item ? "/tasks/" + item.params.stage + "/" + item.params.task : item.to;
}
const analysisDetail: Record<string, string> = {
  "/history": "/dashboard",
  "/notes": "/month",
  "/tags": "/batches",
  "/activity": "/reports",
};

export function routeInfo(path: string) {
  if (path === "/" || path.startsWith("/sites/") || path.startsWith("/p/"))
    return { area: "home", active: "", depth: path === "/" ? 0 : 1 } as const;
  if (Object.hasOwn(analysisDetail, path))
    return { area: "browse", active: analysisDetail[path], depth: 3 } as const;
  if (dashboard.some((item) => item.to === path))
    return { area: "browse", active: path, depth: 2 } as const;
  if (path.startsWith("/stages/")) return { area: "work", active: "/work", depth: 3 } as const;
  const task = path.startsWith("/tasks/") || path === "/paper";
  const active = task && path !== "/tasks/field/lifecycle" ? "/work" : path;
  return { area: "work", active, depth: task ? 4 : 2 } as const;
}
export type Area = ReturnType<typeof routeInfo>["area"];
