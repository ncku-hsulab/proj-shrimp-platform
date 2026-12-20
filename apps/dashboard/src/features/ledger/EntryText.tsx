import type { ReactNode } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ClipboardCheck,
  Droplets,
  FlaskConical,
  Microscope,
  NotebookPen,
  RefreshCcw,
  Scale,
  Shrimp,
  Sprout,
  Wheat,
  Pipette,
  type LucideIcon,
} from "lucide-react";
import type { Event } from "@/api/types";
import { literalMatches } from "./ledger";

const icons: Record<Event["kind"], LucideIcon> = {
  water: Droplets,
  feed: Wheat,
  additive: Pipette,
  sample: Scale,
  check: Microscope,
  stock: Sprout,
  journal: NotebookPen,
  move: ArrowUpFromLine,
  receive: ArrowDownToLine,
  brood: Shrimp,
  lifecycle: RefreshCcw,
  lab: FlaskConical,
  harvest: ClipboardCheck,
};

export function EntryIcon({ kind, size = 15 }: { kind: Event["kind"]; size?: number }) {
  const Icon = icons[kind];
  return <Icon size={size} className={"log-icon log-icon-" + kind} aria-hidden="true" />;
}

export function Hit({ text, search }: { text: string; search: string }) {
  const starts = literalMatches(text, search);
  if (!starts.length) return text;
  const nodes: ReactNode[] = [];
  let from = 0;
  for (const start of starts) {
    if (from < start) nodes.push(text.slice(from, start));
    from = start + search.trim().length;
    nodes.push(<mark key={start}>{text.slice(start, from)}</mark>);
  }
  if (from < text.length) nodes.push(text.slice(from));
  return nodes;
}
