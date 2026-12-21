import type { Notify } from "@ui";
import { createContext, useContext } from "react";
import type { Board, Entry, Event, Pond, Saved, Session, Shipment } from "@/api/types";
import type { Services } from "@/api/queries";
import type { Site } from "@/api/client";
import type { Command } from "@/api/commands.generated";
export type EditorKind = Exclude<Command["kind"], "brood">;
export type EditRequest = {
  pond: Pond;
  kind?: EditorKind;
  event?: Event;
  shipment?: Shipment;
  send?: boolean;
  feedDay?: string;
  // Ponds still open in the list this request came from, in visible order.
  queue?: string[];
  assignment?: import("@/lib/workflow").Assignment;
  journalKind?: "operation" | "incident" | "monthly" | "handover";
  journalDate?: string;
};
export type AppContext = Services & {
  area: import("./routing/destinations").Area;
  user: Session;
  board: Board;
  site: Site;
  selected: Pond;
  select: (site: Site, code?: string) => void;
  edit: (request: EditRequest) => void;
  inspect: (event: Event) => void;
  save: (entry: Entry, command: Command) => Promise<Saved>;
  notice: Notify;
};
export const Context = createContext<AppContext | null>(null);
export function useApp() {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("Workspace unavailable");
  return ctx;
}
