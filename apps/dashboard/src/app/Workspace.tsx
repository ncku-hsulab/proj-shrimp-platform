import { useState, lazy, Suspense, useEffect, useCallback, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, CloudOff } from "lucide-react";
import type { Session, Event, Entry } from "@/api/types";
import type { Site } from "@/api/client";
import type { Command } from "@/api/commands.generated";
import { refreshChange, type Services } from "@/api/queries";
import { watchChanges } from "@/api/live";
import { Loading, Problem } from "@/components/States";
import { Context, type EditRequest } from "./context";
import { SceneProvider } from "@/features/map/SceneSession";
import { useWorkspaceState } from "./state";
import { RouteFrame, useRoutePath } from "./routing/RouteFrame";
import { routeInfo } from "./routing/destinations";
import { Navigation } from "./Navigation";

const Editor = lazy(() => import("@/features/editor/Editor"));
const EventViewer = lazy(() => import("@/features/ledger/EventViewer"));

// A location preference lives for one tab. Drafts and queries never enter storage.
const siteKey = "field.location";
function initialSite(user: Session): Site {
  try {
    const saved = sessionStorage.getItem(siteKey);
    if (saved === "annan" || saved === "hualien") return saved;
  } catch {
    /* A webview may restrict storage. */
  }
  return user.site ?? "annan";
}
const defaults = { annan: "NR2-3", hualien: "12E-1" };
export function Workspace({
  services,
  user,
  logout,
  children,
}: {
  services: Services;
  user: Session;
  logout: () => void;
  children: ReactNode;
}) {
  const area = routeInfo(useRoutePath()).area;
  const { client, api, queries } = services;
  const boardQuery = useQuery(queries.board());
  useEffect(() => watchChanges(api, client), [api, client]);
  const [site, setSite] = useWorkspaceState<Site>("site", () => initialSite(user));
  const [locations, setLocations] = useWorkspaceState("pondSelections", defaults);
  const [editor, setEditor] = useState<EditRequest>();
  const [event, setEvent] = useState<Event>();
  const [toast, notice] = useState("");
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("offline", update);
    window.addEventListener("online", update);
    return () => {
      window.removeEventListener("offline", update);
      window.removeEventListener("online", update);
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => notice(""), 3400);
    return () => clearTimeout(timer);
  }, [toast]);
  const select = useCallback(
    (next: Site, code?: string) => {
      try {
        sessionStorage.setItem(siteKey, next);
      } catch {
        /* Keep using the in-memory value. */
      }
      setSite(next);
      if (code) setLocations((v) => ({ ...v, [next]: code }));
    },
    [setLocations, setSite],
  );
  async function save(entry: Entry, command: Command) {
    try {
      const result = await api.record(entry, command);
      await refreshChange(client, entry, command);
      notice(result.duplicate ? "這筆作業已經儲存" : `${entry.pond} 已儲存 · ${result.summary}`);
      return result;
    } catch (err) {
      if (err instanceof Error && "status" in err) {
        if (err.status === 409) await boardQuery.refetch();
      }
      throw err;
    }
  }
  const board = boardQuery.data;
  if (!board)
    return boardQuery.error ? (
      <Problem error={boardQuery.error} retry={() => void boardQuery.refetch()} />
    ) : (
      <Loading />
    );
  const selected =
    board.ponds.find((p) => p.site === site && p.code === locations[site]) ??
    board.ponds.find((p) => p.site === site);
  if (!selected) return <Problem error={new Error("目前沒有場域配置")} />;
  const edit = (request: EditRequest) => {
    if (area !== "work") return;
    setEvent(undefined);
    setEditor(request);
  };
  return (
    <Context.Provider
      value={{
        ...services,
        area,
        user,
        board,
        site,
        selected,
        select,
        edit,
        inspect: setEvent,
        save,
        notice,
      }}
    >
      <Navigation
        logout={() => {
          try {
            sessionStorage.removeItem(siteKey);
          } catch {
            /* No storage permission. */
          }
          logout();
        }}
      />
      {(!online || boardQuery.isError) && (
        <div aria-live="polite" className="offline">
          <CloudOff size={16} />
          目前顯示上次取得的資料。連線恢復後會更新，未送出的作業請重新送出。
          <button type="button" onClick={() => void boardQuery.refetch()}>
            重試
          </button>
        </div>
      )}
      <SceneProvider>
        <RouteFrame>{children}</RouteFrame>
      </SceneProvider>
      <AnimatePresence>
        {toast && (
          <motion.output
            key={toast}
            className="toast"
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <CheckCircle2 size={18} />
            {toast}
          </motion.output>
        )}
      </AnimatePresence>
      <Suspense fallback={null}>
        {area === "work" && editor && (
          <Editor
            key={editor.event?.id ?? editor.shipment?.id ?? editor.pond.code}
            request={editor}
            close={() => setEditor(undefined)}
          />
        )}
        {event && <EventViewer event={event} close={() => setEvent(undefined)} />}
      </Suspense>
    </Context.Provider>
  );
}
