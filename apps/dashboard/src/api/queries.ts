import {
  QueryClient,
  infiniteQueryOptions,
  queryOptions,
  QueryCache,
  MutationCache,
} from "@tanstack/react-query";
import { ApiError, createApi, type Api, type EventFilter, type Site } from "./client";
import type { Entry } from "./types";
import type { Command } from "./commands.generated";

export function resources(api: Api) {
  return {
    session: () =>
      queryOptions({
        queryKey: ["session"],
        queryFn: ({ signal }) => api.session(signal),
        retry: false,
        staleTime: 5 * 60_000,
      }),
    logbook: (site: Site, month: string) =>
      queryOptions({
        queryKey: ["logbook", site, month],
        queryFn: ({ signal }) => api.logbook(site, month, signal),
        enabled: !!month,
      }),
    month: (site: Site, month: string) =>
      queryOptions({
        queryKey: ["month", site, month],
        queryFn: ({ signal }) => api.month(site, month, signal),
        enabled: !!month,
      }),
    board: () =>
      queryOptions({
        queryKey: ["board"],
        queryFn: ({ signal }) => api.board(signal),
        refetchInterval: 180_000,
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
  function forget() {
    api.setToken("");
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== "session" });
    client.getMutationCache().clear();
  }
  function signOut() {
    forget();
    void client.resetQueries({ queryKey: ["session"] });
  }
  function expired(error: unknown) {
    if (error instanceof ApiError && error.status === 401) signOut();
  }
  const cache = new QueryCache({
    onError: (error, q) => {
      if (q.queryKey[0] !== "session") expired(error);
      else if (error instanceof ApiError && error.status === 401) forget();
    },
  });
  const client = new QueryClient({
    queryCache: cache,
    mutationCache: new MutationCache({ onError: expired }),
    defaultOptions: {
      queries: {
        staleTime: 120_000,
        gcTime: typeof window === "undefined" ? Infinity : 45 * 60_000,
        retry: (n, err) =>
          n < 1 && (!(err instanceof ApiError) || err.status >= 500 || err.status === 0),
        refetchOnReconnect: true,
        refetchOnWindowFocus: true,
      },
      mutations: { retry: false, networkMode: "always" },
    },
  });
  return { client, api, queries: resources(api), signOut };
}
export type Services = ReturnType<typeof createServices>;

export async function refreshChange(client: QueryClient, entry: Entry, command: Command) {
  const changesOtherPonds = ["receive", "move", "brood"].includes(command.kind);
  await client.invalidateQueries({
    predicate: (q) => {
      const [resource, site, code] = q.queryKey;
      switch (resource) {
        case "month":
          return site === entry.site;
        case "pond":
          return site === entry.site && (changesOtherPonds || code === entry.pond);
        case "brood":
          return command.kind === "brood";
        case "board":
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
