import { type Query, QueryClient, infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { ApiError, createApi, type Api, type EventFilter, type Site } from "./client";
import type { Board, Entry, Pond, Trace } from "./types";
import type { Command } from "./commands.generated";
import { isStreaming } from "./live";

// Board revisions track the ledger and family history. Per-pond versions also change
// for backdated corrections and every destination of a multi-pond transfer.
function affectedByBoard(previous: Board, current: Board) {
  const key = (p: Pond) => p.site + "/" + p.code;
  const before = new Map(previous.ponds.map((p) => [key(p), p]));
  const ponds = current.ponds.filter((p) => before.get(key(p))?.version !== p.version);
  const touched = (site?: string, code?: string) =>
    ponds.some((p) => (!site || p.site === site) && (!code || p.code === code));
  const profiles = new Set(
    [
      ...Object.keys(current.profileVersions ?? {}),
      ...Object.keys(previous.profileVersions ?? {}),
    ].filter((id) => current.profileVersions?.[id] !== previous.profileVersions?.[id]),
  );
  const batches = new Set(profiles);
  for (const p of ponds) {
    for (const h of p.holdings) batches.add(h.batchId);
    for (const h of before.get(key(p))?.holdings ?? []) batches.add(h.batchId);
  }
  // A zero receipt closes transit for both sites without touching a pond.
  const receipts = new Map(previous.shipments.map((s) => [s.id, s.received]));
  const transfers = current.shipments.filter(
    (s) => !receipts.has(s.id) || receipts.get(s.id) !== s.received,
  );
  for (const s of transfers) batches.add(s.batchId);

  return (query: Query) => {
    const [resource, param, code] = query.queryKey;
    switch (resource) {
      case "pond":
        return touched(param as Site, code as string);
      case "analysis":
        return touched(param as Site);
      case "month":
        return (
          touched(param as Site) ||
          [...profiles].some((id) => current.batchSites?.[id]?.includes(param as string))
        );
      case "diary":
      case "history":
        return (
          touched(param as Site) || transfers.some((s) => s.source === param || s.target === param)
        );
      case "events": {
        const filter = param as EventFilter;
        return (
          (profiles.size > 0 && !!filter.search) ||
          touched(filter.site, filter.pond) ||
          (!filter.pond &&
            transfers.some((s) => s.received === 0 && (!filter.site || filter.site === s.target)))
        );
      }
      case "trace": {
        const trace = query.state.data as Trace | undefined;
        return batches.has(param as string) || !!trace?.stays.some((s) => touched(s.site, s.pond));
      }
      case "brood":
        return touched("annan");
      default:
        return false;
    }
  };
}

async function loadBoard(api: Api, client: QueryClient, signal: AbortSignal) {
  const previous = client.getQueryState<Board>(["board"]);
  if (!previous?.data) return api.board(signal);
  const login = api.signal();
  // Local saves, reconnect and manual sync can start sibling reads in the
  // same turn. Keep completed reads and join any still in flight.
  const started = client
    .getQueryCache()
    .getAll()
    .map((query) => ({
      query,
      updates: query.state.dataUpdateCount,
      pending:
        query.state.fetchStatus === "fetching" &&
        !(previous.isInvalidated && query.state.isInvalidated)
          ? query.promise
          : undefined,
    }));
  const current = await api.board(signal);
  signal.throwIfAborted();
  login.throwIfAborted();
  const priorDay = previous.data.now?.slice(0, 10);
  const day = current.now?.slice(0, 10);
  const newDay = priorDay && day && priorDay !== day;
  if (previous.data.revision !== current.revision || newDay) {
    const affected = affectedByBoard(previous.data, current);
    const stale = new Set<Query>();
    for (const { query, updates, pending } of started) {
      // A monthly report includes elapsed days even with no overnight events.
      const [resource, , month] = query.queryKey;
      const elapsed =
        (newDay && resource === "analysis") ||
        (newDay &&
          resource === "month" &&
          typeof month === "string" &&
          month >= priorDay.slice(0, 7) &&
          month <= day.slice(0, 7));
      if (!elapsed && !affected(query)) continue;
      // A slow read already in flight before this poll may contain the old
      // revision. Don't let it overwrite the new board, even on first load.
      if (pending && query.state.fetchStatus === "fetching" && query.promise === pending) {
        void query.cancel({ revert: true });
      } else if (!pending && query.state.dataUpdateCount !== updates) continue;
      stale.add(query);
    }
    void client.invalidateQueries({ predicate: (q) => stale.has(q) }, { cancelRefetch: false });
  }
  return current;
}

export function resources(api: Api) {
  return {
    session: () =>
      queryOptions({
        queryKey: ["session"],
        queryFn: ({ signal }) => api.session(signal),
        retry: false,
        staleTime: 5 * 60_000,
      }),
    papers: (site: Site) =>
      queryOptions({
        queryKey: ["papers", site],
        queryFn: ({ signal }) => api.papers(site, signal),
      }),
    paper: (id: string) =>
      queryOptions({
        queryKey: ["paper", id],
        queryFn: ({ signal }) => api.paper(id, signal),
      }),
    materials: (site: Site, id?: string) =>
      queryOptions({
        queryKey: ["materials", site, id],
        queryFn: ({ signal }) => api.materials(site, id, signal),
      }),
    logbook: (site: Site, month: string) =>
      queryOptions({
        queryKey: ["logbook", site, month],
        queryFn: ({ signal }) => api.logbook(site, month, signal),
        enabled: !!month,
      }),
    analysis: (site: Site) =>
      queryOptions({
        queryKey: ["analysis", site],
        queryFn: ({ signal }) => api.analysis(site, signal),
      }),
    diary: (site: Site, month: string, pond: string) =>
      queryOptions({
        queryKey: ["diary", site, month, pond],
        queryFn: ({ signal }) => api.diary(site, month, pond, signal),
        enabled: !!month,
      }),
    month: (site: Site, month: string) =>
      queryOptions({
        queryKey: ["month", site, month],
        queryFn: ({ signal }) => api.month(site, month, signal),
        enabled: !!month,
      }),
    roundReferences: (site: Site, date: string, versions: string) =>
      queryOptions({
        queryKey: ["roundReferences", site, date.slice(0, 7), date, versions],
        queryFn: ({ signal }) => api.roundReferences(site, date, signal),
        enabled: !!date,
        gcTime: typeof window === "undefined" ? Infinity : 5 * 60_000,
      }),
    board: () =>
      queryOptions({
        queryKey: ["board"],
        queryFn: ({ client, signal }) => loadBoard(api, client, signal),
      }),
    history: (site: Site, at: string) =>
      queryOptions({
        queryKey: ["history", site, at],
        queryFn: ({ signal }) => api.history(site, at, signal),
        enabled: !!at,
        gcTime: typeof window === "undefined" ? Infinity : 10 * 60_000,
      }),
    trace: (id: string) =>
      queryOptions({
        queryKey: ["trace", id],
        queryFn: ({ signal }) => api.trace(id, signal),
        enabled: Boolean(id),
      }),
    brood: () => queryOptions({ queryKey: ["brood"], queryFn: ({ signal }) => api.brood(signal) }),
    pond: (site: Site, code: string, query: { cycle?: string; month?: string } = {}) =>
      queryOptions({
        queryKey: ["pond", site, code, query],
        queryFn: ({ signal }) => api.pond(site, code, query, signal),
      }),
    events: (filter: EventFilter) =>
      infiniteQueryOptions({
        queryKey: ["events", filter],
        initialPageParam: undefined as string | undefined,
        queryFn: ({ signal, pageParam }) => api.events({ ...filter, before: pageParam }, signal),
        getNextPageParam: (last) => last.next,
      }),
  };
}
export function createServices(api = createApi()) {
  const client: QueryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: () => (isStreaming(client) ? Infinity : 120_000),
        gcTime: typeof window === "undefined" ? Infinity : 45 * 60_000,
        retry: (n, err) =>
          n < 1 &&
          !(err instanceof DOMException && err.name === "AbortError") &&
          (!(err instanceof ApiError) || err.status >= 500 || err.status === 0),
        // A reconnect carries all versions. Never race it with a blanket
        // focus refetch or evict useful data while switching tabs.
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false, networkMode: "always" },
    },
  });
  function clearAccount(checkingSession: boolean) {
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== "session" });
    client.getMutationCache().clear();
    // /session itself returns the error to Gate. Resetting it here would loop.
    if (!checkingSession) void client.resetQueries({ queryKey: ["session"] });
  }
  api.onUnauthorized(clearAccount);
  function signOut() {
    api.setToken("");
    clearAccount(false);
  }
  return { client, api, queries: resources(api), signOut };
}
export type Services = ReturnType<typeof createServices>;

export async function refreshChange(client: QueryClient, entry: Entry, command: Command) {
  const changesOtherPonds = ["receive", "move", "brood"].includes(command.kind);
  await client.invalidateQueries({
    predicate: (q) => {
      const [resource, site, code] = q.queryKey;
      switch (resource) {
        case "analysis":
        case "month":
          return site === entry.site;
        case "pond":
          return site === entry.site && (changesOtherPonds || code === entry.pond);
        case "brood":
          return command.kind === "brood";
        case "board":
        case "diary":
        case "history":
        case "events":
        case "trace":
          return true;
        default:
          return false;
      }
    },
  });
}
